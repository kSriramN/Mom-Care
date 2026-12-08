-- Apply after the baseline. Imports append records and fill blank profile fields.
begin;
create table public.patient_imports (
  patient_id uuid not null references public.patients(id),
  fingerprint text not null,
  imported_by uuid not null references auth.users(id),
  imported_at timestamptz not null default now(),
  primary key(patient_id,fingerprint)
);
alter table public.patient_imports enable row level security;
revoke all on public.patient_imports from public,anon,authenticated;

create function public.import_patient_transfer(p_patient uuid,p_data jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  v_key text;
  v_rows jsonb;
  v_fingerprint text;
begin
  if not public.care_access(p_patient,array['owner']) then
    raise exception using errcode='42501',message='Only the patient owner can import';
  end if;
  if jsonb_typeof(p_data) is distinct from 'object'
    or p_data->>'format' is distinct from 'sevasetu-patient'
    or p_data->'version' is distinct from '1'::jsonb
    or octet_length(p_data::text)>2000000
    then raise exception 'Unsupported patient transfer file'; end if;
  foreach v_key in array array['medical_records','medication_schedules','diet_plans','vitals','observations','appointments'] loop
    v_rows:=coalesce(p_data->v_key,'[]'::jsonb);
    if jsonb_typeof(v_rows) is distinct from 'array' then raise exception 'Invalid transfer section'; end if;
    if jsonb_array_length(v_rows)>500 then raise exception 'Transfer section exceeds 500 rows'; end if;
  end loop;

  perform 1 from public.patients where id=p_patient for update;
  if not public.care_access(p_patient,array['owner']) then
    raise exception using errcode='42501',message='Only the patient owner can import';
  end if;
  v_fingerprint:=encode(sha256(convert_to(p_data::text,'UTF8')),'hex');
  insert into public.patient_imports(patient_id,fingerprint,imported_by)
    values(p_patient,v_fingerprint,auth.uid()) on conflict do nothing;
  if not found then return false; end if;

  update public.patients set
    date_of_birth=coalesce(date_of_birth,(p_data#>>'{profile,date_of_birth}')::date),
    conditions=coalesce(nullif(trim(conditions),''),nullif(trim(p_data#>>'{profile,conditions}'),'')),
    allergies=coalesce(nullif(trim(allergies),''),nullif(trim(p_data#>>'{profile,allergies}'),'')),
    emergency_contact=coalesce(nullif(trim(emergency_contact),''),nullif(trim(p_data#>>'{profile,emergency_contact}'),''))
    where id=p_patient;

  insert into public.medical_records(patient_id,title,record_type,record_date,notes)
    select distinct p_patient,r.title,r.record_type,r.record_date,r.notes
    from jsonb_to_recordset(p_data->'medical_records') r(title text,record_type text,record_date date,notes text)
    where not exists(select 1 from public.medical_records t where t.patient_id=p_patient
      and (t.title,t.record_type,t.record_date,t.notes) is not distinct from (r.title,r.record_type,r.record_date,r.notes));

  insert into public.medication_schedules(patient_id,name,dose,route,schedule_type,times_local,timezone,starts_on,ends_on,instructions)
    select distinct p_patient,r.name,r.dose,r.route,r.schedule_type,r.times_local,r.timezone,r.starts_on,r.ends_on,r.instructions
    from jsonb_to_recordset(p_data->'medication_schedules') r(
      name text,dose text,route text,schedule_type text,times_local time[],timezone text,starts_on date,ends_on date,instructions text)
    where not exists(select 1 from public.medication_schedules t where t.patient_id=p_patient
      and (t.name,t.dose,t.route,t.schedule_type,t.times_local,t.timezone,t.starts_on,t.ends_on,t.instructions)
        is not distinct from (r.name,r.dose,r.route,r.schedule_type,r.times_local,r.timezone,r.starts_on,r.ends_on,r.instructions));

  insert into public.diet_plans(patient_id,description,quantity_ml,scheduled_time,instructions)
    select distinct p_patient,r.description,r.quantity_ml,r.scheduled_time,r.instructions
    from jsonb_to_recordset(p_data->'diet_plans') r(description text,quantity_ml numeric,scheduled_time time,instructions text)
    where not exists(select 1 from public.diet_plans t where t.patient_id=p_patient
      and (t.description,t.quantity_ml,t.scheduled_time,t.instructions) is not distinct from (r.description,r.quantity_ml,r.scheduled_time,r.instructions));

  insert into public.vitals(patient_id,metric,value,unit,measured_at)
    select distinct p_patient,r.metric,r.value,r.unit,r.measured_at
    from jsonb_to_recordset(p_data->'vitals') r(metric text,value numeric,unit text,measured_at timestamptz)
    where not exists(select 1 from public.vitals t where t.patient_id=p_patient
      and (t.metric,t.value,t.unit,t.measured_at) is not distinct from (r.metric,r.value,r.unit,r.measured_at));

  insert into public.observations(patient_id,notes,created_at)
    select distinct p_patient,r.notes,coalesce(r.created_at,now()) from jsonb_to_recordset(p_data->'observations') r(notes text,created_at timestamptz)
    where not exists(select 1 from public.observations t where t.patient_id=p_patient and t.notes=r.notes
      and (r.created_at is null or t.created_at=r.created_at));

  insert into public.appointments(patient_id,title,starts_at,ends_at,location,notes)
    select distinct p_patient,r.title,r.starts_at,r.ends_at,r.location,r.notes
    from jsonb_to_recordset(p_data->'appointments') r(title text,starts_at timestamptz,ends_at timestamptz,location text,notes text)
    where not exists(select 1 from public.appointments t where t.patient_id=p_patient
      and (t.title,t.starts_at,t.ends_at,t.location,t.notes) is not distinct from (r.title,r.starts_at,r.ends_at,r.location,r.notes));
  return true;
end;
$$;
revoke all on function public.import_patient_transfer(uuid,jsonb) from public,anon;
grant execute on function public.import_patient_transfer(uuid,jsonb) to authenticated;
commit;
