begin;
-- Apply the same overlap lock to newly confirmed drafts and to new plans.
create or replace function public.reject_overlapping_medication_plans() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.verified_at is null or new.archived_at is not null then return new; end if;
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
revoke all on function public.reject_overlapping_medication_plans() from public,anon,authenticated;

create function public.confirm_medication_draft(
  p_patient uuid,p_schedule uuid,p_start date,p_end date,p_expected jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare v_plan public.medication_schedules;
begin
  if not public.care_access(p_patient,array['owner']) then raise exception 'Access denied'; end if;
  if p_start is null or p_end < p_start then raise exception 'Invalid plan dates'; end if;
  perform 1 from public.patients where id=p_patient for update;
  select * into v_plan from public.medication_schedules where patient_id=p_patient and id=p_schedule for update;
  if not found or not public.care_access(p_patient,array['owner']) or v_plan.created_by is distinct from auth.uid()
    or v_plan.archived_at is not null or v_plan.verified_at is not null
    then raise exception 'Draft unavailable or access denied'; end if;
  if jsonb_build_object('name',v_plan.name,'dose',v_plan.dose,'route',v_plan.route,'instructions',v_plan.instructions,
    'schedule_type',v_plan.schedule_type,'times_local',v_plan.times_local,'timezone',v_plan.timezone) is distinct from p_expected
    then raise exception using errcode='40001',message='Draft changed. Refresh before confirming.'; end if;
  update public.medication_schedules set starts_on=p_start,ends_on=p_end,verified_at=now(),verified_by=auth.uid()
    where id=p_schedule and patient_id=p_patient;
end;
$$;
revoke all on function public.confirm_medication_draft(uuid,uuid,date,date,jsonb) from public,anon;
grant execute on function public.confirm_medication_draft(uuid,uuid,date,date,jsonb) to authenticated;
commit;
