-- =====================================================================
--  09_ensure_profile_rpc.sql  |  Safe self-healing RPC for missing profiles
--  Run AFTER 06_instructor_applications.sql.
-- =====================================================================

-- Creates the authenticated user's missing public.profiles row strictly from auth.users.
-- Never accepts role, status, or user_id from the client.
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
  v_req text;
  v_status public.account_status;
  v_name text;
  v_dept text;
  v_inst text;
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

  v_req := case
    when coalesce(v_user.raw_user_meta_data->>'requested_role', 'student') = 'instructor'
      then 'instructor'
    else 'student'
  end;

  v_status := case
    when v_req = 'instructor' then 'pending'::public.account_status
    else 'active'::public.account_status
  end;

  v_name := coalesce(nullif(trim(v_user.raw_user_meta_data->>'full_name'), ''), v_user.email, 'User');
  v_dept := nullif(trim(coalesce(v_user.raw_user_meta_data->>'department', '')), '');
  v_inst := coalesce(nullif(trim(v_user.raw_user_meta_data->>'institution'), ''), 'Independent');

  insert into public.profiles (
    id, full_name, email, role, status, requested_role, department, study_year, bio
  )
  values (
    v_uid,
    v_name,
    v_user.email,
    'student',
    v_status,
    v_req,
    v_dept,
    nullif(trim(coalesce(v_user.raw_user_meta_data->>'study_year', '')), ''),
    nullif(trim(coalesce(v_user.raw_user_meta_data->>'bio', '')), '')
  )
  on conflict (id) do nothing;

  select * into v_profile from public.profiles where id = v_uid;

  if v_req = 'instructor' and not exists (
    select 1 from public.instructor_applications where user_id = v_uid
  ) then
    insert into public.instructor_applications (
      user_id, institution, department, qualifications, bio, reason, cv_path, status
    )
    values (
      v_uid,
      v_inst,
      coalesce(v_dept, 'General'),
      coalesce(nullif(trim(v_user.raw_user_meta_data->>'qualifications'), ''), 'Not specified'),
      coalesce(nullif(trim(coalesce(v_user.raw_user_meta_data->>'bio', '')), ''), 'Instructor applicant'),
      nullif(trim(coalesce(v_user.raw_user_meta_data->>'reason', '')), ''),
      nullif(trim(coalesce(v_user.raw_user_meta_data->>'cv_path', '')), ''),
      'pending'
    );

    insert into public.notifications (user_id, type, message, link)
    select p.id, 'instructor_application',
           'New instructor application from ' || v_name || ' (' || v_inst || ')',
           '/admin/applications'
    from public.profiles p
    where p.role = 'admin' and p.status = 'active';
  end if;

  return v_profile;
end $$;

revoke all on function public.ensure_own_profile() from public, anon;
grant execute on function public.ensure_own_profile() to authenticated;
