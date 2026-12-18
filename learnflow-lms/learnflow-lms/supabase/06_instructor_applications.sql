-- =====================================================================
--  06_instructor_applications.sql  |  Role-choice registration,
--  instructor application queue, atomic admin review, CV & avatar storage,
--  and active-account RLS enforcement.
--  Run AFTER 05_registration_enum.sql.
-- =====================================================================

-- 1. Extend profiles with registration & profile fields
alter table public.profiles
  add column if not exists requested_role text not null default 'student'
    check (requested_role in ('student', 'instructor')),
  add column if not exists department text,
  add column if not exists study_year text,
  add column if not exists bio text;

-- 2. Instructor applications table
create table if not exists public.instructor_applications (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles(id) on delete cascade,
  institution    text not null,
  department     text not null,
  qualifications text not null,
  bio            text not null,
  reason         text,
  cv_path        text,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note    text,
  reviewed_by    uuid references public.profiles(id) on delete set null,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now()
);

create index if not exists idx_instructor_applications_user_created
  on public.instructor_applications (user_id, created_at desc);
create index if not exists idx_instructor_applications_status_created
  on public.instructor_applications (status, created_at desc);

-- Ensure at most one pending application per user at a time
create unique index if not exists uniq_pending_instructor_application
  on public.instructor_applications (user_id)
  where status = 'pending';

-- 3. Update active-account & role helper functions so pending/rejected/suspended users
--    cannot perform active student/instructor/admin database mutations.
create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'active'
  );
$$;

create or replace function public.current_role_is(r public.user_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = r and status = 'active'
  );
$$;

create or replace function public.owns_course(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (
    public.is_active_user()
    and exists (select 1 from public.courses where id = cid and instructor_id = auth.uid())
  ) or public.current_role_is('admin');
$$;

create or replace function public.is_enrolled(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_user()
     and exists (
       select 1 from public.enrollments
       where course_id = cid and student_id = auth.uid()
         and status in ('active', 'completed')
     );
$$;

-- 4. RLS on instructor_applications
alter table public.instructor_applications enable row level security;

drop policy if exists "instructor_applications read" on public.instructor_applications;
create policy "instructor_applications read" on public.instructor_applications
  for select using (
    user_id = auth.uid() or public.current_role_is('admin')
  );

drop policy if exists "instructor_applications applicant update cv" on public.instructor_applications;
create policy "instructor_applications applicant update cv" on public.instructor_applications
  for update
  using (user_id = auth.uid() and status = 'pending')
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and review_note is null
    and reviewed_by is null
    and reviewed_at is null
  );

-- 5. Protect sensitive profile columns (role, status, requested_role) from self-modification
create or replace function public.protect_profile_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.current_role_is('admin') then
    new.role := old.role;
    new.status := old.status;
    new.requested_role := old.requested_role;
  end if;
  return new;
end $$;

-- 6. Update handle_new_user() trigger:
--    - NEVER accepts role from client metadata (always inserts role = 'student').
--    - Accepts only 'student' or 'instructor' for requested_role (defaults to 'student').
--    - For 'instructor': creates profile with status = 'pending', creates an instructor_applications row,
--      and notifies all active admins.
--    - For 'student': creates profile with status = 'active' and optional department/study_year.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_raw_req text := coalesce(new.raw_user_meta_data->>'requested_role', 'student');
  v_req_role text := case when v_raw_req = 'instructor' then 'instructor' else 'student' end;
  v_status public.account_status := case
    when v_req_role = 'instructor' then 'pending'::public.account_status
    else 'active'::public.account_status
  end;
  v_full_name text := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), new.email, 'User');
  v_department text := nullif(trim(coalesce(new.raw_user_meta_data->>'department', '')), '');
  v_study_year text := nullif(trim(coalesce(new.raw_user_meta_data->>'study_year', '')), '');
  v_bio text := nullif(trim(coalesce(new.raw_user_meta_data->>'bio', '')), '');
  v_institution text := coalesce(nullif(trim(new.raw_user_meta_data->>'institution'), ''), 'Independent');
  v_qualifications text := coalesce(nullif(trim(new.raw_user_meta_data->>'qualifications'), ''), 'Not specified');
  v_reason text := nullif(trim(coalesce(new.raw_user_meta_data->>'reason', '')), '');
  v_cv_path text := nullif(trim(coalesce(new.raw_user_meta_data->>'cv_path', '')), '');
begin
  insert into public.profiles (
    id, full_name, email, role, status, requested_role, department, study_year, bio
  )
  values (
    new.id,
    v_full_name,
    new.email,
    'student',
    v_status,
    v_req_role,
    v_department,
    v_study_year,
    v_bio
  );

  if v_req_role = 'instructor' then
    insert into public.instructor_applications (
      user_id, institution, department, qualifications, bio, reason, cv_path, status
    )
    values (
      new.id,
      v_institution,
      coalesce(v_department, 'General'),
      v_qualifications,
      coalesce(v_bio, 'Instructor applicant'),
      v_reason,
      v_cv_path,
      'pending'
    );

    insert into public.notifications (user_id, type, message, link)
    select
      p.id,
      'instructor_application',
      'New instructor application from ' || v_full_name || ' (' || v_institution || ')',
      '/admin/applications'
    from public.profiles p
    where p.role = 'admin' and p.status = 'active';
  end if;

  return new;
end $$;

-- 7. Atomic admin review function: review_instructor_application(application_id, decision, note)
create or replace function public.review_instructor_application(
  application_id uuid,
  decision text,
  note text default null
)
returns public.instructor_applications
language plpgsql
security definer
set search_path = public as $$
declare
  v_admin_id uuid := auth.uid();
  v_app public.instructor_applications;
  v_clean_note text := nullif(trim(coalesce(note, '')), '');
begin
  if v_admin_id is null or not public.current_role_is('admin') then
    raise exception 'Forbidden: admin role required';
  end if;

  if decision not in ('approved', 'rejected') then
    raise exception 'Invalid decision: must be approved or rejected';
  end if;

  select * into v_app
  from public.instructor_applications
  where id = application_id
  for update;

  if not found then
    raise exception 'Application not found';
  end if;

  if v_app.status <> 'pending' then
    raise exception 'Application has already been reviewed';
  end if;

  if decision = 'rejected' and v_clean_note is null then
    raise exception 'A rejection reason is required';
  end if;

  update public.instructor_applications
  set
    status = decision,
    review_note = v_clean_note,
    reviewed_by = v_admin_id,
    reviewed_at = now()
  where id = application_id
  returning * into v_app;

  if decision = 'approved' then
    update public.profiles
    set role = 'instructor', status = 'active'
    where id = v_app.user_id;

    insert into public.notifications (user_id, type, message, link)
    values (
      v_app.user_id,
      'instructor_approved',
      'Your instructor application has been approved! Welcome to LearnFlow Faculty.',
      '/instructor'
    );
  else
    update public.profiles
    set status = 'rejected'
    where id = v_app.user_id;

    insert into public.notifications (user_id, type, message, link)
    values (
      v_app.user_id,
      'instructor_rejected',
      'Your instructor application was not approved: ' || v_clean_note,
      '/rejected'
    );
  end if;

  return v_app;
end $$;

revoke execute on function public.review_instructor_application(uuid, text, text) from public, anon;
grant execute on function public.review_instructor_application(uuid, text, text) to authenticated;

-- 8. Atomic reapplication function for rejected instructors
create or replace function public.submit_instructor_reapplication(
  p_institution text,
  p_department text,
  p_qualifications text,
  p_bio text,
  p_reason text default null,
  p_cv_path text default null
)
returns public.instructor_applications
language plpgsql
security definer
set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_app public.instructor_applications;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_uid
  for update;

  if not found then
    raise exception 'Profile not found';
  end if;

  if v_profile.status <> 'rejected' then
    raise exception 'Only rejected applicants can submit a new application';
  end if;

  if exists (
    select 1 from public.instructor_applications
    where user_id = v_uid and status = 'pending'
  ) then
    raise exception 'You already have a pending application';
  end if;

  insert into public.instructor_applications (
    user_id, institution, department, qualifications, bio, reason, cv_path, status
  )
  values (
    v_uid,
    trim(p_institution),
    trim(p_department),
    trim(p_qualifications),
    trim(p_bio),
    nullif(trim(coalesce(p_reason, '')), ''),
    nullif(trim(coalesce(p_cv_path, '')), ''),
    'pending'
  )
  returning * into v_app;

  update public.profiles
  set
    status = 'pending',
    requested_role = 'instructor',
    department = trim(p_department),
    bio = trim(p_bio)
  where id = v_uid;

  insert into public.notifications (user_id, type, message, link)
  select
    p.id,
    'instructor_application',
    'Reapplied instructor application from ' || v_profile.full_name || ' (' || trim(p_institution) || ')',
    '/admin/applications'
  from public.profiles p
  where p.role = 'admin' and p.status = 'active';

  return v_app;
end $$;

revoke execute on function public.submit_instructor_reapplication(text, text, text, text, text, text) from public, anon;
grant execute on function public.submit_instructor_reapplication(text, text, text, text, text, text) to authenticated;

-- 9. Storage buckets & policies for instructor CVs and user avatars (private buckets)
insert into storage.buckets (id, name, public) values
  ('instructor-cvs', 'instructor-cvs', false),
  ('avatars', 'avatars', false)
on conflict (id) do nothing;

-- instructor-cvs: stored as <user_id>/<filename>.pdf
drop policy if exists "instructor cvs owner" on storage.objects;
create policy "instructor cvs owner" on storage.objects
  for all
  using (
    bucket_id = 'instructor-cvs'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'instructor-cvs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "instructor cvs admin read" on storage.objects;
create policy "instructor cvs admin read" on storage.objects
  for select
  using (
    bucket_id = 'instructor-cvs'
    and public.current_role_is('admin')
  );

-- avatars: stored as <user_id>/<filename>
drop policy if exists "avatars owner" on storage.objects;
create policy "avatars owner" on storage.objects
  for all
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars authenticated read" on storage.objects;
create policy "avatars authenticated read" on storage.objects
  for select
  using (
    bucket_id = 'avatars'
    and auth.uid() is not null
  );

-- 10. Add instructor_applications to Realtime publication if available
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'instructor_applications'
    ) then
      alter publication supabase_realtime add table public.instructor_applications;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';
