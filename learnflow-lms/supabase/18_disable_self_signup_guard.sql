-- =====================================================================
--  18_disable_self_signup_guard.sql
--  Run AFTER 17_departments_profile_fields_and_audit.sql.
--  Blocks direct self-registration at the database layer while keeping
--  existing accounts and deprecated application tables intact.
--
--  MANUAL STEP REQUIRED IN SUPABASE DASHBOARD:
--    Authentication -> Providers / Sign In / User Signups ->
--    Turn OFF "Allow new users to sign up".
-- =====================================================================

-- 1. Block direct Auth sign-ups unless created by the backend admin provisioning service
--    (which sets raw_app_meta_data->>'provisioned_by_admin' = 'true' via service_role).
--    Direct SQL editor inserts with raw_app_meta_data containing that flag also work.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provisioned boolean := coalesce((new.raw_app_meta_data->>'provisioned_by_admin')::boolean, false);
  v_role public.user_role;
  v_role_text text := coalesce(new.raw_app_meta_data->>'role', 'student');
  v_dept_id uuid := null;
  v_user_code text;
  v_contact_email text;
  v_created_by uuid := null;
  v_must_change boolean := coalesce((new.raw_app_meta_data->>'must_change_password')::boolean, true);
begin
  if not v_provisioned then
    raise exception 'Self-registration is disabled. Accounts must be issued by an administrator.';
  end if;

  v_role := case
    when v_role_text in ('student', 'instructor', 'department_head', 'admin')
      then v_role_text::public.user_role
    else 'student'::public.user_role
  end;

  if coalesce(new.raw_app_meta_data->>'department_id', '') ~* '^[0-9a-f-]{36}$' then
    v_dept_id := (new.raw_app_meta_data->>'department_id')::uuid;
  end if;

  if coalesce(new.raw_app_meta_data->>'created_by', '') ~* '^[0-9a-f-]{36}$' then
    v_created_by := (new.raw_app_meta_data->>'created_by')::uuid;
  end if;

  v_user_code := nullif(trim(coalesce(new.raw_app_meta_data->>'user_code', '')), '');
  if v_user_code is null then
    v_user_code := public.next_user_code(v_role, extract(year from now())::integer);
  end if;

  v_contact_email := nullif(trim(coalesce(new.raw_app_meta_data->>'contact_email', '')), '');

  insert into public.profiles (
    id,
    full_name,
    email,
    contact_email,
    user_code,
    role,
    status,
    department_id,
    study_year,
    must_change_password,
    created_by
  )
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), new.email, v_user_code),
    new.email,
    v_contact_email,
    v_user_code,
    v_role,
    'active'::public.account_status,
    v_dept_id,
    nullif(trim(coalesce(new.raw_user_meta_data->>'study_year', '')), ''),
    v_must_change,
    v_created_by
  )
  on conflict (id) do nothing;

  return new;
end $$;

-- Ensure trigger is attached cleanly.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Harden ensure_own_profile(): returns existing profile for already-issued users,
--    but refuses to self-create a new profile from raw_user_meta_data.
create or replace function public.ensure_own_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_user auth.users;
  v_profile public.profiles;
  v_provisioned boolean;
  v_role_text text;
  v_role public.user_role;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if found then
    return v_profile;
  end if;

  select * into v_user from auth.users where id = v_uid;
  if not found then
    raise exception 'Authenticated user not found';
  end if;

  v_provisioned := coalesce((v_user.raw_app_meta_data->>'provisioned_by_admin')::boolean, false);
  if not v_provisioned then
    raise exception 'Self-registration is disabled. Contact your administrator to receive an account.';
  end if;

  v_role_text := coalesce(v_user.raw_app_meta_data->>'role', 'student');
  v_role := case
    when v_role_text in ('student', 'instructor', 'department_head', 'admin')
      then v_role_text::public.user_role
    else 'student'::public.user_role
  end;

  insert into public.profiles (
    id, full_name, email, contact_email, user_code, role, status, must_change_password
  )
  values (
    v_uid,
    coalesce(nullif(trim(v_user.raw_user_meta_data->>'full_name'), ''), v_user.email, 'User'),
    v_user.email,
    nullif(trim(coalesce(v_user.raw_app_meta_data->>'contact_email', '')), ''),
    coalesce(
      nullif(trim(coalesce(v_user.raw_app_meta_data->>'user_code', '')), ''),
      public.next_user_code(v_role, extract(year from now())::integer)
    ),
    v_role,
    'active'::public.account_status,
    coalesce((v_user.raw_app_meta_data->>'must_change_password')::boolean, true)
  )
  on conflict (id) do nothing;

  select * into v_profile from public.profiles where id = v_uid;
  return v_profile;
end $$;

revoke all on function public.ensure_own_profile() from public, anon;
grant execute on function public.ensure_own_profile() to authenticated;

-- 3. Protect all institutional profile columns from non-admin self-modification.
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.current_role_is('admin') then
    new.role := old.role;
    new.status := old.status;
    new.department_id := old.department_id;
    new.user_code := old.user_code;
    new.must_change_password := old.must_change_password;
    new.created_by := old.created_by;
  end if;
  return new;
end $$;

drop trigger if exists protect_profile_columns_trigger on public.profiles;
create trigger protect_profile_columns_trigger
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- 4. Mark legacy self-signup / instructor application artifacts deprecated (data preserved).
comment on table public.instructor_applications is
  'DEPRECATED in Phase 1 (self-registration disabled). Retained for historical records only.';

comment on column public.profiles.requested_role is
  'DEPRECATED in Phase 1 (self-registration disabled). Retained for historical records only.';

notify pgrst, 'reload schema';
