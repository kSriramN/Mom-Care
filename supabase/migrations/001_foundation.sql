-- SevaSetu v1: initial migration for a NEW dedicated Supabase project.
-- Run once in SQL Editor as project administrator. No patient data included.
-- Intentionally no automatic clinical decisions or public file access.
begin;
create table public.patients (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name))>0),
 date_of_birth date, conditions text, allergies text, emergency_contact text,
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create table public.patient_members (
 patient_id uuid not null references public.patients(id), user_id uuid not null references auth.users(id),
 role text not null check(role in ('owner','caregiver','viewer')), finance_access boolean not null default false,
 primary key(patient_id,user_id)
);
create function public.care_access(p uuid, allowed text[], financial boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.patient_members m where m.patient_id=p and m.user_id=auth.uid() and m.role=any(allowed) and (not financial or m.finance_access or m.role='owner'));
$$;
revoke all on function public.care_access(uuid,text[],boolean) from public, anon;
grant execute on function public.care_access(uuid,text[],boolean) to authenticated;
create function public.create_patient(p_name text, p_dob date default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare p uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 insert into public.patients(name,date_of_birth,created_by) values(p_name,p_dob,auth.uid()) returning id into p;
 insert into public.patient_members values(p,auth.uid(),'owner',true);
 return p;
end; $$;
revoke all on function public.create_patient(text,date) from public,anon;
grant execute on function public.create_patient(text,date) to authenticated;
create function public.set_caregiver(p_patient uuid,p_user uuid,p_role text,p_finance boolean default false) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.care_access(p_patient,array['owner']) then raise exception 'Access denied'; end if;
 if p_role not in ('caregiver','viewer') or p_role is null then raise exception 'Invalid role'; end if;
 if exists(select 1 from public.patient_members where patient_id=p_patient and user_id=p_user and role='owner') then raise exception 'Cannot change owner'; end if;
 insert into public.patient_members values(p_patient,p_user,p_role,p_finance) on conflict(patient_id,user_id) do update set role=excluded.role,finance_access=excluded.finance_access;
end; $$;
revoke all on function public.set_caregiver(uuid,uuid,text,boolean) from public,anon;
grant execute on function public.set_caregiver(uuid,uuid,text,boolean) to authenticated;
create function public.revoke_caregiver(p_patient uuid,p_user uuid) returns void
language plpgsql security definer set search_path='' as $$ begin
 if not public.care_access(p_patient,array['owner']) then raise exception 'Access denied'; end if;
 delete from public.patient_members where patient_id=p_patient and user_id=p_user and role<>'owner';
end; $$;
revoke all on function public.revoke_caregiver(uuid,uuid) from public,anon;
grant execute on function public.revoke_caregiver(uuid,uuid) to authenticated;
create table public.medical_records(id uuid primary key default gen_random_uuid(),patient_id uuid not null references public.patients(id),title text not null,record_type text not null,record_date date not null default current_date,notes text,archived_at timestamptz,created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),unique(patient_id,id));
create table public.documents(id uuid primary key default gen_random_uuid(),patient_id uuid not null references public.patients(id),record_id uuid,object_path text not null unique,filename text not null,created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),foreign key(patient_id,record_id) references public.medical_records(patient_id,id),check(split_part(object_path,'/',1)=patient_id::text));
create table public.medication_schedules(id uuid primary key default gen_random_uuid(),patient_id uuid not null references public.patients(id),record_id uuid,name text not null,dose text not null,route text not null,instructions text,schedule_type text not null check(schedule_type in ('fixed','conditional','sos')),times_local time[] not null default '{}',timezone text not null default 'Asia/Kolkata',starts_on date not null,ends_on date,verified_by uuid references auth.users(id),verified_at timestamptz,archived_at timestamptz,created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),unique(patient_id,id),foreign key(patient_id,record_id) references public.medical_records(patient_id,id),check(ends_on is null or ends_on>=starts_on),check(schedule_type<>'fixed' or cardinality(times_local)>0),check((verified_by is null)=(verified_at is null)));
create table public.dose_occurrences(id uuid primary key default gen_random_uuid(),patient_id uuid not null references public.patients(id),schedule_id uuid not null,scheduled_at timestamptz not null,status text not null default 'pending' check(status in ('pending','claimed','given','not_given','uncertain')),claimed_by uuid references auth.users(id),claimed_at timestamptz,completed_at timestamptz,notes text,unique(schedule_id,scheduled_at),unique(patient_id,id),foreign key(patient_id,schedule_id) references public.medication_schedules(patient_id,id));
create table public.dose_logs(id uuid primary key default gen_random_uuid(),patient_id uuid not null,occurrence_id uuid not null,actor uuid not null references auth.users(id),status text not null,notes text,created_at timestamptz not null default now(),foreign key(patient_id,occurrence_id) references public.dose_occurrences(patient_id,id));
create function public.create_dose(p_schedule uuid,p_time timestamptz) returns uuid language plpgsql security definer set search_path='' as $$
declare s public.medication_schedules; d uuid;
begin
 select * into s from public.medication_schedules where id=p_schedule;
 if not found or not public.care_access(s.patient_id,array['owner']) then raise exception 'Access denied'; end if;
 if s.verified_at is null or s.archived_at is not null or s.schedule_type<>'fixed' or (p_time at time zone s.timezone)::date<s.starts_on or (s.ends_on is not null and (p_time at time zone s.timezone)::date>s.ends_on) or not coalesce((p_time at time zone s.timezone)::time=any(s.times_local),false) then raise exception 'Invalid or unverified fixed schedule'; end if;
 insert into public.dose_occurrences(patient_id,schedule_id,scheduled_at) values(s.patient_id,s.id,p_time) on conflict(schedule_id,scheduled_at) do nothing returning id into d;
 if d is null then select id into d from public.dose_occurrences where schedule_id=s.id and scheduled_at=p_time; end if;
 return d;
end; $$;
create function public.claim_dose(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare p uuid;
begin
 update public.dose_occurrences d set status='claimed',claimed_by=auth.uid(),claimed_at=now() where d.id=p_id and d.status='pending' and public.care_access(d.patient_id,array['owner','caregiver']) and exists(select 1 from public.medication_schedules s where s.id=d.schedule_id and s.verified_at is not null and s.archived_at is null) returning patient_id into p;
 if not found then raise exception 'Dose unavailable, already claimed, or access denied'; end if;
 insert into public.dose_logs(patient_id,occurrence_id,actor,status) values(p,p_id,auth.uid(),'claimed');
end; $$;
create function public.finish_dose(p_id uuid,p_status text,p_notes text default null) returns void language plpgsql security definer set search_path='' as $$
declare p uuid;
begin
 if p_status not in ('given','not_given','uncertain') or p_status is null then raise exception 'Invalid outcome'; end if;
 update public.dose_occurrences set status=p_status,completed_at=now(),notes=p_notes where id=p_id and status='claimed' and claimed_by=auth.uid() and public.care_access(patient_id,array['owner','caregiver']) returning patient_id into p;
 if not found then raise exception 'Claim missing or access denied'; end if;
 insert into public.dose_logs(patient_id,occurrence_id,actor,status,notes) values(p,p_id,auth.uid(),p_status,p_notes);
end; $$;
revoke all on function public.create_dose(uuid,timestamptz),public.claim_dose(uuid),public.finish_dose(uuid,text,text) from public,anon;
grant execute on function public.create_dose(uuid,timestamptz),public.claim_dose(uuid),public.finish_dose(uuid,text,text) to authenticated;
create table public.diet_plans(id uuid primary key default gen_random_uuid(),patient_id uuid not null references public.patients(id),description text not null,quantity_ml numeric check(quantity_ml>0),scheduled_time time not null,instructions text,verified_at timestamptz,archived_at timestamptz,created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),unique(patient_id,id));
create table public.feed_logs(id uuid primary key default gen_random_uuid(),patient_id uuid not null references public.patients(id),plan_id uuid not null,scheduled_at timestamptz not null,actual_ml numeric check(actual_ml>=0),flush_ml numeric check(flush_ml>=0),notes text,created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),foreign key(patient_id,plan_id) references public.diet_plans(patient_id,id),unique(plan_id,scheduled_at));
create table public.vitals(id uuid primary key default gen_random_uuid(),patient_id uuid not null references public.patients(id),metric text not null,value numeric not null,unit text not null,measured_at timestamptz not null default now(),created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now());
create table public.observations(id uuid primary key default gen_random_uuid(),patient_id uuid not null references public.patients(id),notes text not null,created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now());
create table public.appointments(id uuid primary key default gen_random_uuid(),patient_id uuid not null references public.patients(id),title text not null,starts_at timestamptz not null,ends_at timestamptz,location text,notes text,created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),check(ends_at is null or ends_at>starts_at));
create table public.expense_events(id uuid primary key default gen_random_uuid(),patient_id uuid not null references public.patients(id),title text not null,starts_on date not null default current_date,ends_on date,status text not null default 'open' check(status in ('open','closed')),created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),unique(patient_id,id),check(ends_on is null or ends_on>=starts_on));
create table public.expense_participants(id uuid primary key default gen_random_uuid(),patient_id uuid not null,event_id uuid not null,name text not null,user_id uuid references auth.users(id),created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),foreign key(patient_id,event_id) references public.expense_events(patient_id,id),unique(patient_id,event_id,id));
create table public.expenses(id uuid primary key default gen_random_uuid(),patient_id uuid not null references public.patients(id),event_id uuid,title text not null,category text not null,amount_paise bigint not null check(amount_paise>0),paid_on date not null default current_date,notes text,created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),foreign key(patient_id,event_id) references public.expense_events(patient_id,id),unique(patient_id,event_id,id));
create table public.expense_contributions(id uuid primary key default gen_random_uuid(),patient_id uuid not null,event_id uuid not null,expense_id uuid not null,participant_id uuid not null,amount_paise bigint not null check(amount_paise>0),created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),foreign key(patient_id,event_id,expense_id) references public.expenses(patient_id,event_id,id),foreign key(patient_id,event_id,participant_id) references public.expense_participants(patient_id,event_id,id),unique(expense_id,participant_id));
create table public.expense_splits(id uuid primary key default gen_random_uuid(),patient_id uuid not null,event_id uuid not null,expense_id uuid not null,participant_id uuid not null,amount_paise bigint not null check(amount_paise>=0),created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),foreign key(patient_id,event_id,expense_id) references public.expenses(patient_id,event_id,id),foreign key(patient_id,event_id,participant_id) references public.expense_participants(patient_id,event_id,id),unique(expense_id,participant_id));
create table public.settlements(id uuid primary key default gen_random_uuid(),patient_id uuid not null,event_id uuid not null,from_participant uuid not null,to_participant uuid not null,amount_paise bigint not null check(amount_paise>0),paid_at timestamptz not null default now(),created_by uuid not null default auth.uid() references auth.users(id),created_at timestamptz not null default now(),foreign key(patient_id,event_id,from_participant) references public.expense_participants(patient_id,event_id,id),foreign key(patient_id,event_id,to_participant) references public.expense_participants(patient_id,event_id,id),check(from_participant<>to_participant));
-- All tables default-deny. Only explicitly granted operations below are available.
do $$ declare t text; begin
 foreach t in array array['patients','patient_members','medical_records','documents','medication_schedules','dose_occurrences','dose_logs','diet_plans','feed_logs','vitals','observations','appointments','expense_events','expense_participants','expenses','expense_contributions','expense_splits','settlements'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 if t='patients' then execute 'create policy member_read on public.patients for select to authenticated using (public.care_access(id,array[''owner'',''caregiver'',''viewer'']))';
 elsif t in ('expense_events','expense_participants','expenses','expense_contributions','expense_splits','settlements') then execute format('create policy member_read on public.%I for select to authenticated using (public.care_access(patient_id,array[''owner'',''caregiver'',''viewer''],true))',t);
 else execute format('create policy member_read on public.%I for select to authenticated using (public.care_access(patient_id,array[''owner'',''caregiver'',''viewer'']))',t); end if;
 end loop;
end $$;
grant update(name,date_of_birth,conditions,allergies,emergency_contact) on public.patients to authenticated;
create policy owner_edit on public.patients for update to authenticated using(public.care_access(id,array['owner'])) with check(public.care_access(id,array['owner']));
do $$ declare t text; begin
 foreach t in array array['medical_records','documents','vitals','observations','appointments'] loop
 execute format('grant insert on public.%I to authenticated',t);
 execute format('create policy caregiver_insert on public.%I for insert to authenticated with check (public.care_access(patient_id,array[''owner'',''caregiver'']) and created_by=auth.uid())',t);
 end loop;
 foreach t in array array['medication_schedules','diet_plans'] loop
 execute format('grant insert on public.%I to authenticated',t);
 execute format('create policy owner_insert on public.%I for insert to authenticated with check (public.care_access(patient_id,array[''owner'']) and created_by=auth.uid())',t);
 end loop;
end $$;
-- Verified medicine author must be the signed-in owner, not an impersonated verifier.
alter table public.medication_schedules add constraint verifier_is_creator check(verified_by is null or verified_by=created_by);
grant insert on public.feed_logs to authenticated;
create policy caregiver_feed on public.feed_logs for insert to authenticated with check(public.care_access(patient_id,array['owner','caregiver']) and created_by=auth.uid() and exists(select 1 from public.diet_plans p where p.id=plan_id and p.patient_id=feed_logs.patient_id and p.verified_at is not null and p.archived_at is null));
-- Finance tables are READ ONLY until transactional split/settlement RPCs are implemented.
-- This prevents inconsistent totals or closing an unsettled event through the API.
-- Private medical files: path must start with patient UUID. No public access or overwrite.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('sevasetu-medical','sevasetu-medical',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp']);
create function public.care_file_access(p_path text,p_roles text[]) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.patient_members where patient_id::text=split_part(p_path,'/',1) and user_id=auth.uid() and role=any(p_roles));
$$;
revoke all on function public.care_file_access(text,text[]) from public,anon;
grant execute on function public.care_file_access(text,text[]) to authenticated;
create policy sevasetu_file_read on storage.objects for select to authenticated using(bucket_id='sevasetu-medical' and public.care_file_access(name,array['owner','caregiver','viewer']));
create policy sevasetu_file_upload on storage.objects for insert to authenticated with check(bucket_id='sevasetu-medical' and public.care_file_access(name,array['owner','caregiver']));
-- Realtime delivery still relies on RLS. Do not enable public broadcasts.
alter publication supabase_realtime add table public.dose_occurrences,public.feed_logs,public.observations;
-- Index membership and patient-scoped queries.
create index patient_members_user_idx on public.patient_members(user_id);
do $$ declare t text; begin foreach t in array array['medical_records','documents','medication_schedules','dose_occurrences','dose_logs','diet_plans','feed_logs','vitals','observations','appointments','expense_events','expense_participants','expenses','expense_contributions','expense_splits','settlements'] loop execute format('create index %I on public.%I(patient_id)',t||'_patient_idx',t); end loop; end $$;
commit;
-- Read-only verification after successful commit:
select tablename,rowsecurity from pg_tables where schemaname='public' and tablename in ('patients','patient_members','medical_records','documents','medication_schedules','dose_occurrences','dose_logs','diet_plans','feed_logs','vitals','observations','appointments','expense_events','expense_participants','expenses','expense_contributions','expense_splits','settlements') order by tablename;
