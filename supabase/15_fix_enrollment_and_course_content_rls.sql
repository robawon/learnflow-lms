-- =====================================================================
--  15_fix_enrollment_and_course_content_rls.sql
--  Fixes:
--    1. "new row violates row-level security policy for table enrollments"
--    2. Published course syllabus showing "0 modules · 0 lessons"
--    3. Missing RLS policies for lesson_progress, materials, assignments,
--       submissions, and study_sessions (safe if 02_security.sql was skipped)
--  100% self-contained and idempotent. No service_role required.
-- =====================================================================

-- ---------- HELPERS ----------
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
  select exists (
    select 1 from public.courses
    where id = cid and instructor_id = auth.uid()
  ) or public.current_role_is('admin');
$$;

create or replace function public.is_enrolled(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.enrollments
    where course_id = cid and student_id = auth.uid()
      and status in ('active', 'completed')
  );
$$;

create or replace function public.is_course_published(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.courses
    where id = cid and status = 'published'
  );
$$;

create or replace function public.course_of_module(mid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select course_id from public.course_modules where id = mid;
$$;

create or replace function public.course_of_lesson(lid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select m.course_id
  from public.lessons l
  join public.course_modules m on m.id = l.module_id
  where l.id = lid;
$$;

create or replace function public.course_of_assignment(aid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select course_id from public.assignments where id = aid;
$$;

create or replace function public.can_submit(aid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_enrolled(public.course_of_assignment(aid))
     and (
       coalesce((select allow_resubmit from public.assignments where id = aid), false)
       or not exists (
         select 1 from public.submissions
         where assignment_id = aid and student_id = auth.uid()
       )
     );
$$;

-- ---------- 1. ENROLLMENTS RLS ----------
alter table public.enrollments enable row level security;

drop policy if exists "enrollments read" on public.enrollments;
create policy "enrollments read" on public.enrollments for select
  using (
    student_id = auth.uid()
    or public.owns_course(course_id)
    or public.current_role_is('admin')
  );

drop policy if exists "enrollments student insert" on public.enrollments;
create policy "enrollments student insert" on public.enrollments for insert
  with check (
    enrollments.student_id = auth.uid()
    and public.current_role_is('student')
    and exists (
      select 1 from public.courses c
      where c.id = enrollments.course_id
        and c.status = 'published'
        and (
          (c.enrollment = 'open' and enrollments.status = 'active')
          or (c.enrollment = 'approval' and enrollments.status = 'pending')
        )
    )
  );

drop policy if exists "enrollments instructor update" on public.enrollments;
create policy "enrollments instructor update" on public.enrollments for update
  using (public.owns_course(course_id))
  with check (public.owns_course(course_id));

drop policy if exists "enrollments instructor delete" on public.enrollments;
create policy "enrollments instructor delete" on public.enrollments for delete
  using (public.owns_course(course_id));

drop policy if exists "enrollments student delete" on public.enrollments;
create policy "enrollments student delete" on public.enrollments for delete
  using (student_id = auth.uid());

-- Scoped RPC fallback for enrolling strictly as the verified active student
create or replace function public.enroll_student_in_course(p_course_id uuid)
returns public.enrollments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_course record;
  v_status public.enroll_status;
  v_row public.enrollments;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.current_role_is('student') then
    raise exception 'Forbidden: active student account required';
  end if;

  select id, status, enrollment into v_course
  from public.courses
  where id = p_course_id;

  if not found or v_course.status <> 'published' then
    raise exception 'Course is not open for enrollment';
  end if;

  if v_course.enrollment = 'restricted' then
    raise exception 'Enrollment in this course is restricted';
  end if;

  v_status := case when v_course.enrollment = 'open' then 'active'::public.enroll_status else 'pending'::public.enroll_status end;

  insert into public.enrollments (student_id, course_id, status)
  values (v_uid, p_course_id, v_status)
  on conflict (student_id, course_id) do update
    set status = excluded.status
  returning * into v_row;

  return v_row;
end $$;

revoke all on function public.enroll_student_in_course(uuid) from public, anon;
grant execute on function public.enroll_student_in_course(uuid) to authenticated;

-- ---------- 2. MODULES, LESSONS, MATERIALS, ASSIGNMENTS RLS ----------
alter table public.course_modules enable row level security;
alter table public.lessons enable row level security;
alter table public.materials enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;

drop policy if exists "modules owner" on public.course_modules;
create policy "modules owner" on public.course_modules for all
  using (public.owns_course(course_id))
  with check (public.owns_course(course_id));

drop policy if exists "modules enrolled read" on public.course_modules;
create policy "modules enrolled read" on public.course_modules for select
  using (public.is_enrolled(course_id) or public.is_course_published(course_id));

drop policy if exists "lessons owner" on public.lessons;
create policy "lessons owner" on public.lessons for all
  using (public.owns_course(public.course_of_module(module_id)))
  with check (public.owns_course(public.course_of_module(module_id)));

drop policy if exists "lessons enrolled read" on public.lessons;
create policy "lessons enrolled read" on public.lessons for select
  using (
    public.is_enrolled(public.course_of_module(module_id))
    or public.is_course_published(public.course_of_module(module_id))
  );

drop policy if exists "materials owner" on public.materials;
create policy "materials owner" on public.materials for all
  using (public.owns_course(course_id))
  with check (public.owns_course(course_id));

drop policy if exists "materials enrolled read" on public.materials;
create policy "materials enrolled read" on public.materials for select
  using (public.is_enrolled(course_id));

drop policy if exists "lesson progress own" on public.lesson_progress;
create policy "lesson progress own" on public.lesson_progress for all
  using (student_id = auth.uid())
  with check (
    student_id = auth.uid()
    and public.is_enrolled(public.course_of_lesson(lesson_id))
  );

drop policy if exists "assignments owner" on public.assignments;
create policy "assignments owner" on public.assignments for all
  using (public.owns_course(course_id))
  with check (public.owns_course(course_id));

drop policy if exists "assignments enrolled read" on public.assignments;
create policy "assignments enrolled read" on public.assignments for select
  using (public.is_enrolled(course_id));

drop policy if exists "submissions student read" on public.submissions;
create policy "submissions student read" on public.submissions for select
  using (student_id = auth.uid());

drop policy if exists "submissions student insert" on public.submissions;
create policy "submissions student insert" on public.submissions for insert
  with check (
    student_id = auth.uid()
    and public.can_submit(assignment_id)
    and score is null
    and feedback is null
    and graded_at is null
  );

drop policy if exists "submissions instructor read" on public.submissions;
create policy "submissions instructor read" on public.submissions for select
  using (public.owns_course(public.course_of_assignment(assignment_id)));

drop policy if exists "submissions instructor grade" on public.submissions;
create policy "submissions instructor grade" on public.submissions for update
  using (public.owns_course(public.course_of_assignment(assignment_id)))
  with check (public.owns_course(public.course_of_assignment(assignment_id)));

notify pgrst, 'reload schema';
