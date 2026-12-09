begin;
create table public.caregiver_invitations (
  token_hash bytea primary key,
  patient_id uuid not null references public.patients(id),
  email text not null,
  role text not null check (role in ('caregiver','viewer')),
  finance_access boolean not null default false,
  created_by uuid not null references auth.users(id),
  expires_at timestamptz not null default now() + interval '2 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id)
);
alter table public.caregiver_invitations enable row level security;
revoke all on public.caregiver_invitations from public,anon,authenticated;

create function public.create_caregiver_invitation(p_patient uuid,p_email text,p_role text,p_finance boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_token uuid:=gen_random_uuid(); v_email text:=lower(trim(p_email));
begin
  if not public.care_access(p_patient,array['owner']) then raise exception 'Access denied'; end if;
  if v_email is null or length(v_email)>254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    or p_role is null or p_role not in ('caregiver','viewer') then raise exception 'Invalid invitation'; end if;
  perform 1 from public.patients where id=p_patient for update;
  -- A replacement link cancels any previous unused link for the same address.
  update public.caregiver_invitations set expires_at=now()
    where patient_id=p_patient and email=v_email and accepted_at is null and expires_at>now();
  insert into public.caregiver_invitations(token_hash,patient_id,email,role,finance_access,created_by)
    values(sha256(convert_to(v_token::text,'UTF8')),p_patient,v_email,p_role,coalesce(p_finance,false),auth.uid());
  return v_token;
end;
$$;

create function public.accept_caregiver_invitation(p_token uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_invite public.caregiver_invitations; v_email text;
begin
  select lower(trim(email)) into v_email from auth.users
    where id=auth.uid() and email_confirmed_at is not null;
  if v_email is null then raise exception 'Confirm the invited email and sign in'; end if;
  select * into v_invite from public.caregiver_invitations
    where token_hash=sha256(convert_to(p_token::text,'UTF8'));
  if not found or v_invite.email<>v_email then raise exception 'Invitation unavailable for this account'; end if;
  perform 1 from public.patients where id=v_invite.patient_id for update;
  select * into v_invite from public.caregiver_invitations
    where token_hash=v_invite.token_hash for update;
  if not found or v_invite.email<>v_email
    or not exists(select 1 from public.patient_members where patient_id=v_invite.patient_id and user_id=v_invite.created_by and role='owner')
    then raise exception 'Invitation unavailable for this account'; end if;
  if v_invite.accepted_at is not null then
    if v_invite.accepted_by=auth.uid() and public.care_access(v_invite.patient_id,array['owner','caregiver','viewer']) then return; end if;
    raise exception 'Invitation unavailable for this account';
  end if;
  if v_invite.expires_at<=now() then raise exception 'Invitation has expired'; end if;
  insert into public.patient_members(patient_id,user_id,role,finance_access)
    values(v_invite.patient_id,auth.uid(),v_invite.role,v_invite.finance_access)
    on conflict(patient_id,user_id) do nothing;
  update public.caregiver_invitations set accepted_at=now(),accepted_by=auth.uid()
    where token_hash=v_invite.token_hash;
end;
$$;
create or replace function public.revoke_caregiver(p_patient uuid,p_user uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.care_access(p_patient,array['owner']) then raise exception 'Access denied'; end if;
  perform 1 from public.patients where id=p_patient for update;
  delete from public.patient_members where patient_id=p_patient and user_id=p_user and role<>'owner';
  update public.caregiver_invitations set expires_at=now()
    where patient_id=p_patient and email=(select lower(trim(email)) from auth.users where id=p_user)
      and accepted_at is null and expires_at>now();
end;
$$;
revoke all on function public.create_caregiver_invitation(uuid,text,text,boolean),
  public.accept_caregiver_invitation(uuid) from public,anon;
grant execute on function public.create_caregiver_invitation(uuid,text,text,boolean),
  public.accept_caregiver_invitation(uuid) to authenticated;
commit;
