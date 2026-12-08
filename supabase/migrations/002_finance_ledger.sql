-- Additive. Apply only with owner approval after staging verification.
begin;
alter table public.expenses add column recurring boolean not null default false;
alter table public.expenses add column payer_name text;
alter table public.settlements add column reverses_id uuid references public.settlements(id);
create unique index settlement_single_reversal on public.settlements(reverses_id) where reverses_id is not null;

create function public.lock_open_event(p_patient uuid, p_event uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not public.care_access(p_patient, array['owner','caregiver'], true) then
    raise exception 'Access denied';
  end if;
  perform 1 from public.expense_events
    where id=p_event and patient_id=p_patient and status='open' for update;
  if not found then raise exception 'Event is unavailable or closed'; end if;
end;
$$;

create function public.create_expense_event(p_patient uuid, p_title text, p_start date, p_end date) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  if not public.care_access(p_patient, array['owner','caregiver'], true) then
    raise exception 'Access denied';
  end if;
  if nullif(trim(p_title),'') is null then raise exception 'Title required'; end if;
  insert into public.expense_events(patient_id,title,starts_on,ends_on)
    values(p_patient,trim(p_title),p_start,p_end) returning id into v_id;
  return v_id;
end;
$$;

create function public.add_expense_participant(p_patient uuid, p_event uuid, p_name text) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform public.lock_open_event(p_patient,p_event);
  if nullif(trim(p_name),'') is null then raise exception 'Name required'; end if;
  insert into public.expense_participants(patient_id,event_id,name) values(p_patient,p_event,trim(p_name));
end;
$$;

create function public.record_expense(
  p_request uuid, p_patient uuid, p_event uuid, p_title text, p_category text,
  p_amount bigint, p_paid_on date, p_recurring boolean, p_payer_name text,
  p_payer uuid, p_participants uuid[], p_shares bigint[]
) returns void language plpgsql security definer set search_path='' as $$
declare v_inserted uuid;
begin
  if not public.care_access(p_patient,array['owner','caregiver'],true) then raise exception 'Access denied'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 9007199254740991
    or nullif(trim(p_title),'') is null or nullif(trim(p_category),'') is null
    then raise exception 'Invalid expense'; end if;
  if p_event is null then
    if nullif(trim(p_payer_name),'') is null or p_payer is not null
      or coalesce(cardinality(p_participants),0) <> 0 or coalesce(cardinality(p_shares),0) <> 0
      then raise exception 'Standalone expense requires a payer name'; end if;
  else
    perform public.lock_open_event(p_patient,p_event);
    if p_payer is null or coalesce(cardinality(p_participants),0)=0 or
      cardinality(p_participants) is distinct from cardinality(p_shares) or
      exists(select 1 from unnest(p_shares) s where s is null or s<0) or
      (select sum(s) from unnest(p_shares) s) is distinct from p_amount::numeric or
      (select count(distinct u) from unnest(p_participants) u)<>cardinality(p_participants)
      then raise exception 'Invalid event allocation'; end if;
  end if;
  insert into public.expenses(id,patient_id,event_id,title,category,amount_paise,paid_on,recurring,payer_name)
    values(p_request,p_patient,p_event,trim(p_title),trim(p_category),p_amount,p_paid_on,p_recurring,nullif(trim(p_payer_name),''))
    on conflict(id) do nothing returning id into v_inserted;
  if v_inserted is null then
    if exists(select 1 from public.expenses where id=p_request and patient_id=p_patient and created_by=auth.uid()) then return; end if;
    raise exception 'Expense request unavailable';
  end if;
  if p_event is not null then
    insert into public.expense_contributions(patient_id,event_id,expense_id,participant_id,amount_paise)
      values(p_patient,p_event,p_request,p_payer,p_amount);
    insert into public.expense_splits(patient_id,event_id,expense_id,participant_id,amount_paise)
      select p_patient,p_event,p_request,s.participant,s.amount from unnest(p_participants,p_shares) as s(participant,amount);
  end if;
end;
$$;

create function public.expense_balances(p_patient uuid,p_event uuid)
returns table(participant_id uuid, balance numeric)
language sql stable security invoker set search_path='' as $$
  select p.id,coalesce(sum(entries.delta),0)
  from public.expense_participants p
  left join (
    select c.participant_id,c.amount_paise::numeric as delta from public.expense_contributions c where c.patient_id=p_patient and c.event_id=p_event
    union all select s.participant_id,-s.amount_paise::numeric from public.expense_splits s where s.patient_id=p_patient and s.event_id=p_event
    union all select t.from_participant,t.amount_paise::numeric from public.settlements t where t.patient_id=p_patient and t.event_id=p_event
    union all select t.to_participant,-t.amount_paise::numeric from public.settlements t where t.patient_id=p_patient and t.event_id=p_event
  ) entries on entries.participant_id=p.id
  where p.patient_id=p_patient and p.event_id=p_event
  group by p.id;
$$;

create function public.record_settlement(
  p_request uuid,p_patient uuid,p_event uuid,p_from uuid,p_to uuid,p_amount bigint
) returns void language plpgsql security definer set search_path='' as $$
declare v_from numeric; v_to numeric;
begin
  perform public.lock_open_event(p_patient,p_event);
  if exists(select 1 from public.settlements where id=p_request and patient_id=p_patient and event_id=p_event and created_by=auth.uid()
     and from_participant=p_from and to_participant=p_to and amount_paise=p_amount and reverses_id is null) then return; end if;
  select balance into v_from from public.expense_balances(p_patient,p_event) where participant_id=p_from;
  select balance into v_to from public.expense_balances(p_patient,p_event) where participant_id=p_to;
  if v_from is null or v_to is null or p_amount is null or p_amount<=0 or p_amount>least(-v_from,v_to)
    then raise exception 'Settlement exceeds outstanding balance'; end if;
  insert into public.settlements(id,patient_id,event_id,from_participant,to_participant,amount_paise)
    values(p_request,p_patient,p_event,p_from,p_to,p_amount);
end;
$$;

create function public.reverse_settlement(p_patient uuid,p_event uuid,p_settlement uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform public.lock_open_event(p_patient,p_event);
  if not public.care_access(p_patient,array['owner'],true) then raise exception 'Access denied'; end if;
  insert into public.settlements(patient_id,event_id,from_participant,to_participant,amount_paise,reverses_id)
    select patient_id,event_id,to_participant,from_participant,amount_paise,id
    from public.settlements where patient_id=p_patient and event_id=p_event and id=p_settlement and reverses_id is null
    on conflict(reverses_id) where reverses_id is not null do nothing;
end;
$$;

create function public.close_expense_event(p_patient uuid,p_event uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform public.lock_open_event(p_patient,p_event);
  if not public.care_access(p_patient,array['owner'],true) then raise exception 'Access denied'; end if;
  if exists(select 1 from public.expense_balances(p_patient,p_event) where balance<>0)
    then raise exception 'Outstanding balances remain'; end if;
  update public.expense_events set status='closed' where id=p_event and patient_id=p_patient;
end;
$$;

revoke all on function public.lock_open_event(uuid,uuid),
 public.create_expense_event(uuid,text,date,date), public.add_expense_participant(uuid,uuid,text),
 public.record_expense(uuid,uuid,uuid,text,text,bigint,date,boolean,text,uuid,uuid[],bigint[]),
 public.expense_balances(uuid,uuid), public.record_settlement(uuid,uuid,uuid,uuid,uuid,bigint),
 public.reverse_settlement(uuid,uuid,uuid), public.close_expense_event(uuid,uuid) from public,anon;
grant execute on function public.create_expense_event(uuid,text,date,date), public.add_expense_participant(uuid,uuid,text),
 public.record_expense(uuid,uuid,uuid,text,text,bigint,date,boolean,text,uuid,uuid[],bigint[]),
 public.expense_balances(uuid,uuid), public.record_settlement(uuid,uuid,uuid,uuid,uuid,bigint),
 public.reverse_settlement(uuid,uuid,uuid), public.close_expense_event(uuid,uuid) to authenticated;
commit;
