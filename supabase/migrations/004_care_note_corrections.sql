-- Apply after staging validation. Existing note history is retained.
begin;
alter table public.observations add column removed_at timestamptz;
drop policy member_read on public.observations;
create policy member_read on public.observations for select to authenticated
  using (removed_at is null and public.care_access(patient_id,array['owner','caregiver','viewer']));

create table public.care_note_revisions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  entity text not null check(entity in ('observations','medical_records','appointments')),
  entity_id uuid not null,
  actor uuid not null references auth.users(id),
  previous_note text,
  action text not null check(action in ('amend','remove')),
  changed_at timestamptz not null default now()
);
alter table public.care_note_revisions enable row level security;
revoke all on public.care_note_revisions from public,anon,authenticated;
grant select on public.care_note_revisions to authenticated;
create policy note_revision_owner_read on public.care_note_revisions for select to authenticated
  using (public.care_access(patient_id,array['owner']));

create function public.correct_care_note(p_patient uuid,p_entity text,p_id uuid,p_expected text,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare
  v_author uuid;
  v_previous text;
  v_inactive timestamptz;
  v_next text := nullif(trim(p_note),'');
begin
  if p_entity is null or p_entity not in ('observations','medical_records','appointments')
    or not public.care_access(p_patient,array['owner','caregiver'])
    then raise exception using errcode='42501',message='Note unavailable or access denied'; end if;

  execute format('select created_by,notes,%s from public.%I where patient_id=$1 and id=$2 for update',
    case p_entity when 'observations' then 'removed_at' when 'medical_records' then 'archived_at' else 'null::timestamptz' end,
    p_entity)
    into v_author,v_previous,v_inactive using p_patient,p_id;
  if v_author is null or v_inactive is not null
    or not public.care_access(p_patient,array['owner','caregiver'])
    or (v_author<>auth.uid() and not public.care_access(p_patient,array['owner']))
    then raise exception using errcode='42501',message='Note unavailable or access denied'; end if;
  if v_previous is distinct from p_expected then
    raise exception using errcode='40001',message='Note changed. Refresh before trying again.';
  end if;
  if v_next is not distinct from v_previous then return; end if;

  insert into public.care_note_revisions(patient_id,entity,entity_id,actor,previous_note,action)
    values(p_patient,p_entity,p_id,auth.uid(),v_previous,case when v_next is null then 'remove' else 'amend' end);
  if p_entity='observations' and v_next is null then
    update public.observations set removed_at=now() where patient_id=p_patient and id=p_id;
  else
    execute format('update public.%I set notes=$1 where patient_id=$2 and id=$3', p_entity)
      using v_next,p_patient,p_id;
  end if;
end;
$$;
revoke all on function public.correct_care_note(uuid,text,uuid,text,text) from public,anon;
grant execute on function public.correct_care_note(uuid,text,uuid,text,text) to authenticated;
commit;
