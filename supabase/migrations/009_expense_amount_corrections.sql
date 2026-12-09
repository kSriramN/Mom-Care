-- Requires migration 002. Amount corrections keep an audit trail.
begin;
create table public.expense_amount_revisions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  expense_id uuid not null references public.expenses(id),
  actor uuid not null references auth.users(id),
  previous_amount_paise bigint not null,
  new_amount_paise bigint not null,
  previous_allocations jsonb not null,
  changed_at timestamptz not null default now()
);
alter table public.expense_amount_revisions enable row level security;
revoke all on public.expense_amount_revisions from public,anon,authenticated;
grant select on public.expense_amount_revisions to authenticated;
create policy expense_amount_owner_read on public.expense_amount_revisions for select to authenticated
  using (public.care_access(patient_id,array['owner'],true));

create function public.correct_expense_amount(p_patient uuid,p_expense uuid,p_expected bigint,p_amount bigint)
returns void language plpgsql security definer set search_path='' as $$
declare
  v_event uuid;
  v_expense public.expenses;
  v_contributions jsonb;
  v_splits jsonb;
begin
  if not public.care_access(p_patient,array['owner','caregiver'],true) then
    raise exception using errcode='42501',message='Access denied';
  end if;
  if p_amount is null or p_amount<=0 or p_amount>9007199254740991 then raise exception 'Invalid expense amount'; end if;
  select event_id into v_event from public.expenses where id=p_expense and patient_id=p_patient;
  if v_event is not null then perform public.lock_open_event(p_patient,v_event); end if;
  select * into v_expense from public.expenses where id=p_expense and patient_id=p_patient for update;
  if not found or not public.care_access(p_patient,array['owner','caregiver'],true) or
    (v_expense.created_by<>auth.uid() and not public.care_access(p_patient,array['owner'],true)) then
    raise exception using errcode='42501',message='Expense unavailable or access denied';
  end if;
  if v_expense.amount_paise is distinct from p_expected then
    raise exception using errcode='40001',message='Expense amount changed. Refresh before trying again.';
  end if;
  if p_amount=p_expected then return; end if;

  if v_event is not null then
    if exists(select 1 from public.settlements where patient_id=p_patient and event_id=v_event
      and reverses_id is null and not exists(select 1 from public.settlements r where r.reverses_id=settlements.id))
      then raise exception using errcode='55000',message='Reverse existing settlements before changing event amounts'; end if;
    select jsonb_object_agg(participant_id::text,amount_paise) into v_contributions
      from public.expense_contributions where expense_id=p_expense;
    select jsonb_object_agg(participant_id::text,amount_paise) into v_splits
      from public.expense_splits where expense_id=p_expense;
    if (select sum(value::bigint) from jsonb_each_text(v_contributions)) is distinct from p_expected::numeric or
       (select sum(value::bigint) from jsonb_each_text(v_splits)) is distinct from p_expected::numeric
      then raise exception 'The existing allocations are incomplete'; end if;

    -- Use existing allocation proportions with deterministic largest-remainder rounding.
    with weights as (
      select participant_id,amount_paise::numeric*p_amount as product
      from public.expense_contributions where expense_id=p_expense
    ), rounded as (
      select participant_id,div(product,p_expected) as whole,
        row_number() over (order by mod(product,p_expected) desc,participant_id) as rank
      from weights
    ), revised as (
      select participant_id,whole+case when rank<=p_amount-sum(whole) over () then 1 else 0 end as amount
      from rounded
    )
    update public.expense_contributions c set amount_paise=r.amount
      from revised r where c.expense_id=p_expense and c.participant_id=r.participant_id;
    -- Contribution rows require a positive amount. A correction that rounds a
    -- payer to zero is rejected by that constraint and rolls back completely.

    with weights as (
      select participant_id,amount_paise::numeric*p_amount as product
      from public.expense_splits where expense_id=p_expense
    ), rounded as (
      select participant_id,div(product,p_expected) as whole,
        row_number() over (order by mod(product,p_expected) desc,participant_id) as rank
      from weights
    ), revised as (
      select participant_id,whole+case when rank<=p_amount-sum(whole) over () then 1 else 0 end as amount
      from rounded
    )
    update public.expense_splits s set amount_paise=r.amount
      from revised r where s.expense_id=p_expense and s.participant_id=r.participant_id;
  end if;

  update public.expenses set amount_paise=p_amount where id=p_expense and patient_id=p_patient;
  insert into public.expense_amount_revisions(patient_id,expense_id,actor,previous_amount_paise,new_amount_paise,previous_allocations)
    values(p_patient,p_expense,auth.uid(),p_expected,p_amount,jsonb_build_object('contributions',v_contributions,'splits',v_splits));
end;
$$;
revoke all on function public.correct_expense_amount(uuid,uuid,bigint,bigint) from public,anon;
grant execute on function public.correct_expense_amount(uuid,uuid,bigint,bigint) to authenticated;
commit;
