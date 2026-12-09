-- Additive. Existing records and schedules are retained.
begin;
create table public.care_archive_log (
  id bigint generated always as identity primary key,
  patient_id uuid not null references public.patients(id),
  entity text not null check(entity in ('medical_record','medication_schedule','diet_plan')),
  entity_id uuid not null,
  actor uuid not null references auth.users(id),
  reason text not null check(length(trim(reason))>0),
  archived_at timestamptz not null default now()
);
alter table public.care_archive_log enable row level security;
revoke all on public.care_archive_log from public,anon,authenticated;
grant select on public.care_archive_log to authenticated;
create policy archive_members_read on public.care_archive_log for select to authenticated
  using(public.care_access(patient_id,array['owner','caregiver','viewer']));

create function public.archive_care_item(p_patient uuid,p_entity text,p_id uuid,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare v_changed uuid;
begin
  if not public.care_access(p_patient,array['owner']) then raise exception 'Access denied'; end if;
  if nullif(trim(p_reason),'') is null then raise exception 'Archive reason required'; end if;
  case p_entity
    when 'medical_record' then
      update public.medical_records set archived_at=now() where patient_id=p_patient and id=p_id and archived_at is null returning id into v_changed;
    when 'medication_schedule' then
      -- Serialize archival with acquisition of pending claims for this schedule.
      perform 1 from public.medication_schedules where patient_id=p_patient and id=p_id for update;
      if exists(select 1 from public.dose_occurrences where patient_id=p_patient and schedule_id=p_id and status in ('claimed','uncertain'))
        then raise exception 'Reconcile claimed or uncertain doses before archiving this plan'; end if;
      update public.medication_schedules set archived_at=now() where patient_id=p_patient and id=p_id and archived_at is null returning id into v_changed;
    when 'diet_plan' then
      update public.diet_plans set archived_at=now() where patient_id=p_patient and id=p_id and archived_at is null returning id into v_changed;
    else raise exception 'Unknown item';
  end case;
  if v_changed is null then raise exception 'Item unavailable or already archived'; end if;
  insert into public.care_archive_log(patient_id,entity,entity_id,actor,reason)
    values(p_patient,p_entity,p_id,auth.uid(),trim(p_reason));
end;
$$;

-- Migration 007 can install this function and trigger before 003 is applied.
create or replace function public.reject_overlapping_medication_plans() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.verified_at is null or new.archived_at is not null then return new; end if;
  -- Hold a patient lock through commit, including concurrent direct API inserts.
  perform 1 from public.patients where id=new.patient_id for update;
  if exists (
    select 1 from public.medication_schedules s
    where s.patient_id=new.patient_id and s.id<>new.id and s.archived_at is null and s.verified_at is not null
      and lower(trim(s.name))=lower(trim(new.name))
      and s.starts_on<=coalesce(new.ends_on,'infinity'::date)
      and new.starts_on<=coalesce(s.ends_on,'infinity'::date)
  ) then raise exception 'Overlapping confirmed plan for this medicine'; end if;
  return new;
end;
$$;
drop trigger if exists verified_medicine_plan_overlap on public.medication_schedules;
create trigger verified_medicine_plan_overlap
  before insert or update of verified_at on public.medication_schedules
  for each row execute function public.reject_overlapping_medication_plans();

create or replace function public.claim_dose(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare v_patient uuid; v_plan public.medication_schedules; v_instant timestamptz;
begin
  select s.* into v_plan from public.medication_schedules s
    join public.dose_occurrences d on d.schedule_id=s.id and d.patient_id=s.patient_id
    where d.id=p_id and public.care_access(d.patient_id,array['owner','caregiver'])
    for update of s;
  if not found or v_plan.verified_at is null or v_plan.archived_at is not null then
    raise exception 'Dose unavailable or access denied';
  end if;
  select scheduled_at into v_instant from public.dose_occurrences where id=p_id;
  -- This also guards equivalent same-time occurrences already created before this migration.
  perform pg_advisory_xact_lock(hashtextextended(v_plan.patient_id::text || ':' || lower(trim(v_plan.name)),0));
  if exists (
    select 1 from public.dose_occurrences d join public.medication_schedules s on s.id=d.schedule_id
    where d.patient_id=v_plan.patient_id and d.id<>p_id and d.scheduled_at=v_instant
      and lower(trim(s.name))=lower(trim(v_plan.name)) and d.status<>'pending'
  ) then raise exception 'Another matching dose already has a claim or outcome'; end if;
  update public.dose_occurrences d set status='claimed',claimed_by=auth.uid(),claimed_at=now()
    where d.id=p_id and d.status='pending' and public.care_access(d.patient_id,array['owner','caregiver'])
    returning patient_id into v_patient;
  if not found then raise exception 'Dose unavailable, already claimed, or access denied'; end if;
  insert into public.dose_logs(patient_id,occurrence_id,actor,status) values(v_patient,p_id,auth.uid(),'claimed');
end;
$$;

create function public.reconcile_dose(p_id uuid,p_status text,p_notes text) returns void
language plpgsql security definer set search_path='' as $$
declare v_patient uuid;
begin
  if p_status is null or p_status not in ('given','not_given') or nullif(trim(p_notes),'') is null
    then raise exception 'A confirmed outcome and reason are required'; end if;
  update public.dose_occurrences set status=p_status,completed_at=now(),notes=trim(p_notes)
    where id=p_id and status='uncertain' and public.care_access(patient_id,array['owner'])
    returning patient_id into v_patient;
  if not found then raise exception 'Uncertain dose unavailable or access denied'; end if;
  insert into public.dose_logs(patient_id,occurrence_id,actor,status,notes)
    values(v_patient,p_id,auth.uid(),p_status,trim(p_notes));
end;
$$;

revoke all on function public.reconcile_dose(uuid,text,text) from public,anon;
grant execute on function public.reconcile_dose(uuid,text,text) to authenticated;
revoke all on function public.archive_care_item(uuid,text,uuid,text),
  public.reject_overlapping_medication_plans(),public.claim_dose(uuid) from public,anon;
grant execute on function public.archive_care_item(uuid,text,uuid,text),public.claim_dose(uuid) to authenticated;
commit;
