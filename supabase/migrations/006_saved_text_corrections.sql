begin;
create table public.saved_text_revisions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id),
  entity text not null,
  entity_id uuid not null,
  actor uuid not null references auth.users(id),
  previous_values jsonb not null,
  changed_at timestamptz not null default now()
);
alter table public.saved_text_revisions enable row level security;
revoke all on public.saved_text_revisions from public,anon,authenticated;
grant select on public.saved_text_revisions to authenticated;
create policy saved_text_owner_read on public.saved_text_revisions for select to authenticated
  using (public.care_access(patient_id,array['owner']));

create function public.correct_saved_text(
  p_patient uuid,p_entity text,p_id uuid,p_expected jsonb,p_values jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare
  v_required text[];
  v_optional text[];
  v_finance boolean;
  v_owner_only boolean;
  v_row jsonb;
  v_event uuid;
  v_column text;
  v_previous jsonb := '{}'::jsonb;
  v_updates jsonb := '{}'::jsonb;
  v_current jsonb;
  v_value text;
  v_assignments text;
begin
  case p_entity
    when 'medical_records' then v_required:=array['title','record_type']; v_optional:=array['notes'];
    when 'documents' then v_required:=array['filename']; v_optional:='{}';
    when 'appointments' then v_required:=array['title']; v_optional:=array['location','notes'];
    when 'medication_schedules' then v_required:=array['name','dose','route']; v_optional:=array['instructions'];
    when 'diet_plans' then v_required:=array['description']; v_optional:=array['instructions'];
    when 'feed_logs' then v_required:='{}'; v_optional:=array['notes'];
    when 'dose_occurrences' then v_required:='{}'; v_optional:=array['notes'];
    when 'vitals' then v_required:=array['metric','unit']; v_optional:='{}';
    when 'expenses' then v_required:=array['title','category']; v_optional:=array['payer_name','notes'];
    when 'expense_events' then v_required:=array['title']; v_optional:='{}';
    when 'expense_participants' then v_required:=array['name']; v_optional:='{}';
    else raise exception using errcode='22023',message='Unsupported entry';
  end case;
  v_finance:=p_entity in ('expenses','expense_events','expense_participants');
  v_owner_only:=p_entity in ('medication_schedules','diet_plans');
  if not public.care_access(p_patient,
    case when v_owner_only then array['owner'] else array['owner','caregiver'] end,v_finance)
    then raise exception using errcode='42501',message='Entry unavailable or access denied'; end if;

  if jsonb_typeof(p_values) is distinct from 'object' or jsonb_typeof(p_expected) is distinct from 'object'
    or octet_length(p_values::text)>240000 or octet_length(p_expected::text)>240000
    then raise exception using errcode='22023',message='Invalid text correction'; end if;

  -- Lock a finance event first so text corrections serialize with event closure.
  if v_finance then
    if p_entity='expense_events' then
      v_event:=p_id;
    else
      execute format('select event_id from public.%I where patient_id=$1 and id=$2',p_entity)
        into v_event using p_patient,p_id;
    end if;
    if v_event is not null then
      perform 1 from public.expense_events where patient_id=p_patient and id=v_event and status='open' for update;
      if not found then raise exception using errcode='55000',message='Closed events cannot be changed'; end if;
    end if;
  end if;

  execute format('select to_jsonb(t) from public.%I t where patient_id=$1 and id=$2 for update',p_entity)
    into v_row using p_patient,p_id;
  if v_row is null or not public.care_access(p_patient,
    case when v_owner_only then array['owner'] else array['owner','caregiver'] end,v_finance)
    or (coalesce(v_row->>'created_by',v_row->>'claimed_by') is distinct from auth.uid()::text
      and not public.care_access(p_patient,array['owner'],v_finance))
    then raise exception using errcode='42501',message='Entry unavailable or access denied'; end if;

  if v_row->>'archived_at' is not null or (v_owner_only and v_row->>'verified_at' is not null)
    or (p_entity='dose_occurrences' and v_row->>'status' not in ('given','not_given','uncertain'))
    then raise exception using errcode='55000',message='This entry cannot be edited in its current state'; end if;

  for v_column in select jsonb_object_keys(p_values) loop
    if not (v_column=any(v_required) or v_column=any(v_optional)) or not (v_row ? v_column)
      or not (p_expected ? v_column) or jsonb_typeof(p_values->v_column) not in ('string','null')
      then raise exception using errcode='22023',message='Invalid text field'; end if;
    v_current:=v_row->v_column;
    if v_current is distinct from p_expected->v_column then
      raise exception using errcode='40001',message='Text changed. Refresh before trying again.';
    end if;
    v_value:=nullif(trim(p_values->>v_column),'');
    if (v_column=any(v_required) and v_value is null) or length(v_value)>50000 then
      raise exception using errcode='22023',message='A required field is blank or text is too long';
    end if;
    if v_row->>v_column is distinct from v_value then
      v_previous:=v_previous || jsonb_build_object(v_column,v_current);
      v_updates:=v_updates || jsonb_build_object(v_column,v_value);
    end if;
  end loop;
  if v_updates='{}'::jsonb then return; end if;

  select string_agg(format('%I=$1->>%L',name,name),',') into v_assignments from jsonb_object_keys(v_updates) name;
  execute format('update public.%I set %s where patient_id=$2 and id=$3',p_entity,v_assignments)
    using v_updates,p_patient,p_id;
  insert into public.saved_text_revisions(patient_id,entity,entity_id,actor,previous_values)
    values(p_patient,p_entity,p_id,auth.uid(),v_previous);
end;
$$;
revoke all on function public.correct_saved_text(uuid,text,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.correct_saved_text(uuid,text,uuid,jsonb,jsonb) to authenticated;
commit;
