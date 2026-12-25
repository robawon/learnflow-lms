-- =====================================================================
--  21_department_assignments_and_rls.sql
--  Run AFTER 20_auth_login_lockout_and_must_change.sql.
--  Phase 4:
--    - Adds profiles.section and enrollments.assigned_by
--    - Updates owns_course() to recognize course_instructors (owner | co)
--    - Updates teaches_student() for co-instructors & department heads
--    - Adds is_department_head_of_course() helper
--    - Removes student self-enrollment RLS policies & revokes RPC
--    - Grants department heads scoped management of courses, instructors,
--      and student enrollments inside their own department + read-only progress
--    - Updates instructor & admin dashboard RPCs + adds get_department_head_dashboard()
-- =====================================================================

-- ---------- 1. SCHEMA ADDITIONS ----------
alter table public.profiles
  add column if not exists section text;

create index if not exists idx_profiles_dept_year_section
  on public.profiles (department_id, study_year, section);

alter table public.enrollments
  add column if not exists assigned_by uuid references public.profiles(id) on delete set null;

-- ---------- 2. UPDATED OWNERSHIP & SCOPING HELPERS ----------
create or replace function public.is_department_head_of_course(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.courses c
    join public.profiles p on p.id = auth.uid()
    where c.id = cid
      and p.role = 'department_head'
      and p.status = 'active'
      and p.department_id is not null
      and c.department_id = p.department_id
  );
$$;

revoke all on function public.is_department_head_of_course(uuid) from public, anon;
grant execute on function public.is_department_head_of_course(uuid) to authenticated;

-- Recognizes primary instructor, any assigned co-instructor in course_instructors, or active admin.
create or replace function public.owns_course(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_role_is('admin')
    or exists (
      select 1 from public.courses c
      where c.id = cid and c.instructor_id = auth.uid()
    )
    or exists (
      select 1 from public.course_instructors ci
      where ci.course_id = cid and ci.instructor_id = auth.uid()
    );
$$;

-- Recognizes students enrolled in any course taught by caller (owner or co),
-- or students inside a department head's department, or active admins.
create or replace function public.teaches_student(sid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_role_is('admin')
    or exists (
      select 1
      from public.enrollments e
      where e.student_id = sid
        and e.status in ('active', 'completed')
        and public.owns_course(e.course_id)
    )
    or exists (
      select 1
      from public.profiles viewer
      join public.profiles target on target.id = sid
      where viewer.id = auth.uid()
        and viewer.role = 'department_head'
        and viewer.status = 'active'
        and viewer.department_id is not null
        and target.department_id = viewer.department_id
    );
$$;

create or replace function public.is_enrolled(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.enrollments
    where course_id = cid
      and student_id = auth.uid()
      and status in ('active', 'completed')
  );
$$;

-- ---------- 3. PROFILES READ (DEPT HEAD VISIBILITY) ----------
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select
  using (
    id = auth.uid()
    or public.current_role_is('admin')
    or public.teaches_student(id)
    or (
      department_id is not null
      and public.is_department_head_of(department_id)
    )
  );

-- ---------- 4. REMOVE STUDENT SELF-ENROLLMENT ----------
-- Revoke legacy self-enrollment RPC (kept for migration history, never callable by clients).
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'enroll_student_in_course'
  ) then
    revoke all on function public.enroll_student_in_course(uuid) from public, anon, authenticated;
  end if;
end $$;

alter table public.enrollments enable row level security;

drop policy if exists "enrollments student insert" on public.enrollments;
drop policy if exists "enrollments student delete" on public.enrollments;
drop policy if exists "enrollments read" on public.enrollments;
drop policy if exists "enrollments instructor update" on public.enrollments;
drop policy if exists "enrollments instructor delete" on public.enrollments;
drop policy if exists "enrollments dept insert" on public.enrollments;
drop policy if exists "enrollments dept update" on public.enrollments;
drop policy if exists "enrollments dept delete" on public.enrollments;

create policy "enrollments read" on public.enrollments for select
  using (
    student_id = auth.uid()
    or public.owns_course(course_id)
    or public.is_department_head_of_course(course_id)
    or public.current_role_is('admin')
  );

-- Only admins or the department head of the course's department may enroll students.
create policy "enrollments dept insert" on public.enrollments for insert
  with check (
    public.current_role_is('admin')
    or public.is_department_head_of_course(course_id)
  );

create policy "enrollments dept update" on public.enrollments for update
  using (
    public.current_role_is('admin')
    or public.is_department_head_of_course(course_id)
    or public.owns_course(course_id)
  )
  with check (
    public.current_role_is('admin')
    or public.is_department_head_of_course(course_id)
    or public.owns_course(course_id)
  );

create policy "enrollments dept delete" on public.enrollments for delete
  using (
    public.current_role_is('admin')
    or public.is_department_head_of_course(course_id)
  );

-- ---------- 5. COURSES & COURSE_INSTRUCTORS RLS ----------
alter table public.course_instructors enable row level security;

drop policy if exists "course_instructors read" on public.course_instructors;
create policy "course_instructors read" on public.course_instructors
  for select using (
    instructor_id = auth.uid()
    or public.owns_course(course_id)
    or public.is_department_head_of_course(course_id)
    or public.is_enrolled(course_id)
    or public.current_role_is('admin')
  );

drop policy if exists "course_instructors admin write" on public.course_instructors;
drop policy if exists "course_instructors dept write" on public.course_instructors;
create policy "course_instructors dept write" on public.course_instructors
  for all
  using (
    public.current_role_is('admin')
    or public.is_department_head_of_course(course_id)
  )
  with check (
    public.current_role_is('admin')
    or public.is_department_head_of_course(course_id)
  );

-- Update courses policies so department heads can see, create, and assign instructors within their department.
drop policy if exists "courses read" on public.courses;
create policy "courses read" on public.courses for select
  using (
    status = 'published'
    or public.owns_course(id)
    or public.is_enrolled(id)
    or public.is_department_head_of_course(id)
    or public.current_role_is('admin')
  );

drop policy if exists "courses instructor insert" on public.courses;
create policy "courses instructor insert" on public.courses for insert
  with check (
    (public.current_role_is('instructor') and instructor_id = auth.uid())
    or (department_id is not null and public.is_department_head_of(department_id))
    or public.current_role_is('admin')
  );

drop policy if exists "courses owner update" on public.courses;
create policy "courses owner update" on public.courses for update
  using (
    public.owns_course(id)
    or public.is_department_head_of_course(id)
    or public.current_role_is('admin')
  )
  with check (
    public.owns_course(id)
    or (department_id is not null and public.is_department_head_of(department_id))
    or public.current_role_is('admin')
  );

-- Keep instructor course creation RPC synced with department_id and course_instructors.
create or replace function public.create_instructor_course(
  p_title text,
  p_description text default null,
  p_category text default null,
  p_kind text default 'theory',
  p_objectives text default null,
  p_prerequisites text default null,
  p_enrollment text default 'restricted',
  p_min_quiz_score int default 50
)
returns public.courses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_dept uuid;
  v_row public.courses;
begin
  if v_uid is null or not (public.current_role_is('instructor') or public.current_role_is('admin') or public.current_role_is('department_head')) then
    raise exception 'Forbidden: active instructor, department head, or admin required';
  end if;

  select department_id into v_dept from public.profiles where id = v_uid;

  insert into public.courses (
    instructor_id, department_id, title, description, category, kind,
    objectives, prerequisites, enrollment, min_quiz_score, status
  )
  values (
    v_uid, v_dept, trim(p_title), p_description, p_category,
    coalesce(nullif(trim(p_kind), ''), 'theory')::public.course_kind,
    p_objectives, p_prerequisites,
    coalesce(nullif(trim(p_enrollment), ''), 'restricted')::public.enroll_type,
    coalesce(p_min_quiz_score, 50),
    'draft'
  )
  returning * into v_row;

  insert into public.course_instructors (course_id, instructor_id, role, assigned_by)
  values (v_row.id, v_uid, 'owner', v_uid)
  on conflict (course_id, instructor_id) do nothing;

  return v_row;
end $$;

-- ---------- 6. READ-ONLY PROGRESS VISIBILITY FOR INSTRUCTORS & DEPT HEADS ----------
drop policy if exists "lesson progress instructor read" on public.lesson_progress;
create policy "lesson progress instructor read" on public.lesson_progress for select
  using (
    student_id = auth.uid()
    or public.owns_course(public.course_of_lesson(lesson_id))
    or public.is_department_head_of_course(public.course_of_lesson(lesson_id))
    or public.current_role_is('admin')
  );

drop policy if exists "modules dept head read" on public.course_modules;
create policy "modules dept head read" on public.course_modules for select
  using (public.is_department_head_of_course(course_id));

drop policy if exists "lessons dept head read" on public.lessons;
create policy "lessons dept head read" on public.lessons for select
  using (public.is_department_head_of_course(public.course_of_module(module_id)));

drop policy if exists "assignments dept head read" on public.assignments;
create policy "assignments dept head read" on public.assignments for select
  using (public.is_department_head_of_course(course_id));

drop policy if exists "submissions dept head read" on public.submissions;
create policy "submissions dept head read" on public.submissions for select
  using (public.is_department_head_of_course(public.course_of_assignment(assignment_id)));

-- ---------- 7. UPDATED DASHBOARD RPCS ----------
create or replace function public.get_instructor_dashboard()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_waiting_grading int := 0;
  v_pending_enrollments int := 0;
  v_total_students int := 0;
  v_late_submissions int := 0;
  v_latest_avg_score numeric := null;
  v_courses_by_status jsonb;
  v_upcoming_deadlines jsonb;
begin
  if v_uid is null or not public.current_role_is('instructor') then
    raise exception 'Forbidden: instructor role required';
  end if;

  -- Submissions waiting for grading across owned and co-taught courses
  select count(*)::int into v_waiting_grading
  from submissions s
  join assignments a on a.id = s.assignment_id
  where public.owns_course(a.course_id)
    and s.score is null;

  select count(*)::int into v_pending_enrollments
  from enrollments e
  where public.owns_course(e.course_id)
    and e.status = 'pending';

  select count(distinct e.student_id)::int into v_total_students
  from enrollments e
  where public.owns_course(e.course_id)
    and e.status = 'active';

  select count(*)::int into v_late_submissions
  from submissions s
  join assignments a on a.id = s.assignment_id
  where public.owns_course(a.course_id)
    and s.submitted_at > a.due_at;

  select round(avg(s.score)::numeric, 1) into v_latest_avg_score
  from submissions s
  where s.assignment_id = (
    select a.id
    from assignments a
    join submissions sub on sub.assignment_id = a.id
    where public.owns_course(a.course_id)
      and sub.score is not null
    order by sub.graded_at desc
    limit 1
  )
  and s.score is not null;

  select jsonb_build_object(
    'draft', count(*) filter (where status = 'draft'),
    'published', count(*) filter (where status = 'published'),
    'archived', count(*) filter (where status = 'archived')
  ) into v_courses_by_status
  from courses c
  where c.instructor_id = v_uid
     or exists (
       select 1 from course_instructors ci
       where ci.course_id = c.id and ci.instructor_id = v_uid
     );

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_upcoming_deadlines
  from (
    select a.id, a.title, a.due_at, c.title as course_title,
      (select count(*)::int from submissions s where s.assignment_id = a.id) as submitted_count,
      (select count(*)::int from enrollments e where e.course_id = c.id and e.status = 'active') as total_students
    from assignments a
    join courses c on c.id = a.course_id
    where public.owns_course(c.id)
      and a.due_at >= v_now
    order by a.due_at asc
    limit 3
  ) t;

  return jsonb_build_object(
    'waiting_grading', v_waiting_grading,
    'pending_enrollments', v_pending_enrollments,
    'total_students', v_total_students,
    'late_submissions', v_late_submissions,
    'latest_avg_score', v_latest_avg_score,
    'courses_by_status', v_courses_by_status,
    'upcoming_deadlines', v_upcoming_deadlines,
    'updated_at', v_now
  );
end;
$$;

create or replace function public.get_admin_dashboard()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_today_start timestamptz := date_trunc('day', now() at time zone 'Africa/Addis_Ababa') at time zone 'Africa/Addis_Ababa';
  v_week_start timestamptz := date_trunc('week', now() at time zone 'Africa/Addis_Ababa') at time zone 'Africa/Addis_Ababa';
  v_users_by_role jsonb;
  v_new_signups_week int := 0;
  v_suspended_accounts int := 0;
  v_courses_by_status jsonb;
  v_active_enrollments int := 0;
  v_pending_enrollments int := 0;
  v_submissions_today int := 0;
  v_sessions_today int := 0;
  v_recent_signups jsonb;
begin
  if v_uid is null or not public.current_role_is('admin') then
    raise exception 'Forbidden: admin role required';
  end if;

  select jsonb_build_object(
    'student', count(*) filter (where role = 'student'),
    'instructor', count(*) filter (where role = 'instructor'),
    'department_head', count(*) filter (where role = 'department_head'),
    'admin', count(*) filter (where role = 'admin')
  ) into v_users_by_role
  from profiles;

  select count(*)::int into v_new_signups_week from profiles where created_at >= v_week_start;
  select count(*)::int into v_suspended_accounts from profiles where status = 'suspended';

  select jsonb_build_object(
    'draft', count(*) filter (where status = 'draft'),
    'published', count(*) filter (where status = 'published'),
    'archived', count(*) filter (where status = 'archived')
  ) into v_courses_by_status
  from courses;

  select count(*)::int into v_active_enrollments from enrollments where status = 'active';
  select count(*)::int into v_pending_enrollments from enrollments where status = 'pending';
  select count(*)::int into v_submissions_today from submissions where submitted_at >= v_today_start;
  select count(*)::int into v_sessions_today from study_sessions
  where status in ('completed', 'partial') and planned_start >= v_today_start;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_recent_signups
  from (
    select id, full_name, email, user_code, role, status, created_at
    from profiles
    order by created_at desc
    limit 5
  ) t;

  return jsonb_build_object(
    'users_by_role', v_users_by_role,
    'new_signups_week', v_new_signups_week,
    'suspended_accounts', v_suspended_accounts,
    'courses_by_status', v_courses_by_status,
    'active_enrollments', v_active_enrollments,
    'pending_enrollments', v_pending_enrollments,
    'submissions_today', v_submissions_today,
    'sessions_today', v_sessions_today,
    'recent_signups', v_recent_signups,
    'updated_at', v_now
  );
end;
$$;

create or replace function public.get_department_head_dashboard(p_department_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.current_role_is('admin');
  v_dept_id uuid;
  v_courses_total int := 0;
  v_courses_published int := 0;
  v_instructors_total int := 0;
  v_students_total int := 0;
  v_active_enrollments int := 0;
  v_avg_lesson_pct numeric := 0;
  v_pending_requests int := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_is_admin and p_department_id is not null then
    v_dept_id := p_department_id;
  elsif public.current_role_is('department_head') or v_is_admin then
    select department_id into v_dept_id from public.profiles where id = v_uid;
  else
    raise exception 'Forbidden: department head or admin role required';
  end if;

  if v_dept_id is null then
    return jsonb_build_object(
      'department_id', null,
      'courses_total', 0,
      'courses_published', 0,
      'instructors_total', 0,
      'students_total', 0,
      'active_enrollments', 0,
      'avg_lesson_pct', 0,
      'pending_requests', 0,
      'updated_at', now()
    );
  end if;

  select count(*)::int, count(*) filter (where status = 'published')::int
    into v_courses_total, v_courses_published
  from courses
  where department_id = v_dept_id;

  select count(*)::int into v_instructors_total
  from profiles
  where department_id = v_dept_id and role = 'instructor' and status = 'active';

  select count(*)::int into v_students_total
  from profiles
  where department_id = v_dept_id and role = 'student' and status = 'active';

  select count(*)::int into v_active_enrollments
  from enrollments e
  join courses c on c.id = e.course_id
  where c.department_id = v_dept_id and e.status in ('active', 'completed');

  select coalesce(round(avg(pct)::numeric, 1), 0) into v_avg_lesson_pct
  from (
    select
      case when total_l.cnt > 0 then (done_l.cnt::numeric / total_l.cnt::numeric) * 100 else null end as pct
    from enrollments e
    join courses c on c.id = e.course_id
    cross join lateral (
      select count(*)::int as cnt
      from lessons l
      join course_modules cm on cm.id = l.module_id
      where cm.course_id = c.id
    ) total_l
    cross join lateral (
      select count(*)::int as cnt
      from lesson_progress lp
      join lessons l on l.id = lp.lesson_id
      join course_modules cm on cm.id = l.module_id
      where cm.course_id = c.id and lp.student_id = e.student_id
    ) done_l
    where c.department_id = v_dept_id
      and e.status in ('active', 'completed')
  ) sub
  where pct is not null;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'account_requests'
  ) then
    select count(*)::int into v_pending_requests
    from account_requests
    where department_id = v_dept_id and status = 'pending';
  end if;

  return jsonb_build_object(
    'department_id', v_dept_id,
    'courses_total', v_courses_total,
    'courses_published', v_courses_published,
    'instructors_total', v_instructors_total,
    'students_total', v_students_total,
    'active_enrollments', v_active_enrollments,
    'avg_lesson_pct', v_avg_lesson_pct,
    'pending_requests', v_pending_requests,
    'updated_at', now()
  );
end;
$$;

revoke all on function public.get_department_head_dashboard(uuid) from public, anon;
grant execute on function public.get_department_head_dashboard(uuid) to authenticated;

notify pgrst, 'reload schema';
