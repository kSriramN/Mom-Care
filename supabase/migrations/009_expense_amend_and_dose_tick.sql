-- Additive. Apply after migrations 001-008, after staging verification.
-- 1. Lets owners (any entry) and finance caregivers (their own entries) amend an expense's amount/date/split
--    or remove it. Removal is a void: the row and its history are kept, and every change is audited.
-- 2. Lets a caregiver tick a dose as given in one atomic step, and prepare the day's doses without the owner.
begin;

alter table public.expenses
  add column voided_at timestamptz,
  add column voided_by uuid references auth.users(id),
  add column void_reason text;

create table public.expense_revisions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  expense_id uuid not null references public.expenses(id),
  action text not null check (action in ('amended','voided')),
  actor uuid not null references auth.users(id),
  previous jsonb not null,
  reason text,
  changed_at timestamptz not null default now()
);
create index expense_revisions_patient_idx on public.expense_revisions(patient_id);
alter table public.expense_revisions enable row level security;
revoke all on public.expense_revisions from public, anon, authenticated;
grant select on public.expense_revisions to authenticated;
create policy expense_revisions_read on public.expense_revisions for select to authenticated
  using (public.care_access(patient_id, array['owner','caregiver'], true));

-- Voided expenses no longer count towards balances.
create or replace function public.expense_balances(p_patient uuid, p_event uuid)
returns table(participant_id uuid, balance numeric)
language sql stable security invoker set search_path='' as $$
  select p.id, coalesce(sum(entries.delta), 0)
  from public.expense_participants p
  left join (
    select c.participant_id, c.amount_paise::numeric as delta from public.expense_contributions c
      join public.expenses e on e.id = c.expense_id and e.voided_at is null
      where c.patient_id = p_patient and c.event_id = p_event
    union all select s.participant_id, -s.amount_paise::numeric from public.expense_splits s
      join public.expenses e on e.id = s.expense_id and e.voided_at is null
      where s.patient_id = p_patient and s.event_id = p_event
    union all select t.from_participant, t.amount_paise::numeric from public.settlements t where t.patient_id = p_patient and t.event_id = p_event
    union all select t.to_participant, -t.amount_paise::numeric from public.settlements t where t.patient_id = p_patient and t.event_id = p_event
  ) entries on entries.participant_id = p.id
  where p.patient_id = p_patient and p.event_id = p_event
  group by p.id;
$$;

-- Shared guard: caller needs finance access, an open event (if any), and must own the entry unless they are the patient owner.
create function public.lock_changeable_expense(p_patient uuid, p_expense uuid) returns public.expenses
language plpgsql security definer set search_path='' as $$
declare v_event uuid; v_row public.expenses;
begin
  if not public.care_access(p_patient, array['owner','caregiver'], true) then raise exception 'Access denied'; end if;
  select event_id into v_event from public.expenses where id = p_expense and patient_id = p_patient;
  if not found then raise exception 'Expense unavailable'; end if;
  if v_event is not null then
    perform public.lock_open_event(p_patient, v_event);
    if exists (select 1 from public.settlements s where s.patient_id = p_patient and s.event_id = v_event and s.reverses_id is null
      and not exists (select 1 from public.settlements r where r.reverses_id = s.id)) then
      raise exception 'Reverse the recorded settlements before changing expenses';
    end if;
  end if;
  select * into v_row from public.expenses where id = p_expense and patient_id = p_patient for update;
  if v_row.voided_at is not null then raise exception 'Expense unavailable'; end if;
  if v_row.created_by is distinct from auth.uid() and not public.care_access(p_patient, array['owner'], true) then
    raise exception 'Access denied';
  end if;
  return v_row;
end;
$$;

create function public.expense_snapshot(p_expense uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'amount_paise', e.amount_paise, 'paid_on', e.paid_on,
    'contributions', coalesce((select jsonb_agg(jsonb_build_object('participant_id', c.participant_id, 'amount_paise', c.amount_paise)) from public.expense_contributions c where c.expense_id = e.id), '[]'::jsonb),
    'splits', coalesce((select jsonb_agg(jsonb_build_object('participant_id', s.participant_id, 'amount_paise', s.amount_paise)) from public.expense_splits s where s.expense_id = e.id), '[]'::jsonb))
  from public.expenses e where e.id = p_expense;
$$;

create function public.amend_expense(
  p_patient uuid, p_expense uuid, p_amount bigint, p_paid_on date,
  p_payer uuid, p_participants uuid[], p_shares bigint[]
) returns void language plpgsql security definer set search_path='' as $$
declare v_row public.expenses; v_previous jsonb;
begin
  v_row := public.lock_changeable_expense(p_patient, p_expense);
  if p_amount is null or p_amount <= 0 or p_amount > 9007199254740991 or p_paid_on is null then
    raise exception 'Invalid expense';
  end if;
  if v_row.event_id is null then
    if p_payer is not null or coalesce(cardinality(p_participants), 0) <> 0 or coalesce(cardinality(p_shares), 0) <> 0 then
      raise exception 'Standalone expenses have no split';
    end if;
  else
    if p_payer is null or coalesce(cardinality(p_participants), 0) = 0
      or cardinality(p_participants) is distinct from cardinality(p_shares)
      or exists (select 1 from unnest(p_shares) s where s is null or s < 0)
      or (select sum(s) from unnest(p_shares) s) is distinct from p_amount::numeric
      or (select count(distinct u) from unnest(p_participants) u) <> cardinality(p_participants)
      then raise exception 'Invalid event allocation'; end if;
  end if;
  v_previous := public.expense_snapshot(p_expense);
  update public.expenses set amount_paise = p_amount, paid_on = p_paid_on where id = p_expense;
  if v_row.event_id is not null then
    delete from public.expense_contributions where expense_id = p_expense;
    delete from public.expense_splits where expense_id = p_expense;
    insert into public.expense_contributions(patient_id, event_id, expense_id, participant_id, amount_paise)
      values (p_patient, v_row.event_id, p_expense, p_payer, p_amount);
    insert into public.expense_splits(patient_id, event_id, expense_id, participant_id, amount_paise)
      select p_patient, v_row.event_id, p_expense, s.participant, s.amount from unnest(p_participants, p_shares) as s(participant, amount);
  end if;
  insert into public.expense_revisions(patient_id, expense_id, action, actor, previous)
    values (p_patient, p_expense, 'amended', auth.uid(), v_previous);
end;
$$;

create function public.void_expense(p_patient uuid, p_expense uuid, p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare v_row public.expenses; v_previous jsonb;
begin
  v_row := public.lock_changeable_expense(p_patient, p_expense);
  if nullif(trim(p_reason), '') is null or length(p_reason) > 2000 then raise exception 'A reason is required'; end if;
  v_previous := public.expense_snapshot(p_expense);
  update public.expenses set voided_at = now(), voided_by = auth.uid(), void_reason = trim(p_reason) where id = p_expense;
  insert into public.expense_revisions(patient_id, expense_id, action, actor, previous, reason)
    values (p_patient, p_expense, 'voided', auth.uid(), v_previous, trim(p_reason));
end;
$$;

-- One-tap administration: claim and outcome in a single transaction. The first caller wins; a second tap is rejected.
create function public.give_dose(p_id uuid, p_notes text default null) returns void
language plpgsql security definer set search_path='' as $$
declare v_patient uuid;
begin
  update public.dose_occurrences d
    set status = 'given', claimed_by = auth.uid(), claimed_at = now(), completed_at = now(), notes = nullif(trim(p_notes), '')
    where d.id = p_id and d.status = 'pending'
      and public.care_access(d.patient_id, array['owner','caregiver'])
      and exists (select 1 from public.medication_schedules s where s.id = d.schedule_id and s.verified_at is not null and s.archived_at is null)
    returning d.patient_id into v_patient;
  if not found then raise exception 'Dose unavailable, already recorded, or access denied'; end if;
  insert into public.dose_logs(patient_id, occurrence_id, actor, status) values (v_patient, p_id, auth.uid(), 'claimed');
  insert into public.dose_logs(patient_id, occurrence_id, actor, status, notes) values (v_patient, p_id, auth.uid(), 'given', nullif(trim(p_notes), ''));
end;
$$;

-- Creates the day's doses from confirmed fixed plans so caregivers do not wait for the owner.
create function public.prepare_doses(p_patient uuid, p_date date) returns integer
language plpgsql security definer set search_path='' as $$
declare v_count integer;
begin
  if not public.care_access(p_patient, array['owner','caregiver']) then raise exception 'Access denied'; end if;
  if p_date is null then raise exception 'Date required'; end if;
  with wanted as (
    select s.patient_id, s.id as schedule_id, ((p_date + t.time_of_day)::timestamp at time zone s.timezone) as scheduled_at
    from public.medication_schedules s, lateral unnest(s.times_local) as t(time_of_day)
    where s.patient_id = p_patient and s.schedule_type = 'fixed' and s.verified_at is not null and s.archived_at is null
      and p_date >= s.starts_on and (s.ends_on is null or p_date <= s.ends_on)
  ), added as (
    insert into public.dose_occurrences(patient_id, schedule_id, scheduled_at)
      select patient_id, schedule_id, scheduled_at from wanted
      on conflict (schedule_id, scheduled_at) do nothing returning 1
  )
  select count(*) into v_count from added;
  return v_count;
end;
$$;

revoke all on function public.lock_changeable_expense(uuid,uuid), public.expense_snapshot(uuid),
  public.amend_expense(uuid,uuid,bigint,date,uuid,uuid[],bigint[]), public.void_expense(uuid,uuid,text),
  public.give_dose(uuid,text), public.prepare_doses(uuid,date) from public, anon, authenticated;
grant execute on function public.amend_expense(uuid,uuid,bigint,date,uuid,uuid[],bigint[]), public.void_expense(uuid,uuid,text),
  public.give_dose(uuid,text), public.prepare_doses(uuid,date) to authenticated;
commit;
