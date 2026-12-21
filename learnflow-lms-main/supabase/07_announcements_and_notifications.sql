-- =====================================================================
--  07_announcements_and_notifications.sql
--  RLS policies for course announcements, automatic in-app notification
--  triggers (announcements, assignments, graded submissions, enrollments),
--  and Realtime publication updates.
--  Run AFTER 06_instructor_applications.sql.
-- =====================================================================

-- 1. Announcements indexes & RLS policies
create index if not exists idx_announcements_course_created
  on public.announcements (course_id, created_at desc);

drop policy if exists "announcements read" on public.announcements;
create policy "announcements read" on public.announcements
  for select using (
    public.owns_course(course_id) or public.is_enrolled(course_id)
  );

drop policy if exists "announcements insert" on public.announcements;
create policy "announcements insert" on public.announcements
  for insert with check (
    public.owns_course(course_id) and author_id = auth.uid()
  );

drop policy if exists "announcements update" on public.announcements;
create policy "announcements update" on public.announcements
  for update
  using (public.owns_course(course_id))
  with check (public.owns_course(course_id));

drop policy if exists "announcements delete" on public.announcements;
create policy "announcements delete" on public.announcements
  for delete using (public.owns_course(course_id));

-- 2. Notification triggers (SECURITY DEFINER so instructors/admins notify enrolled
--    students atomically without requiring service_role in backend code).

-- Notify active students when a course announcement is posted
create or replace function public.notify_course_announcement()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_course_title text;
begin
  select title into v_course_title from public.courses where id = new.course_id;

  insert into public.notifications (user_id, type, message, link)
  select
    e.student_id,
    'announcement',
    coalesce(v_course_title, 'Course') || ': ' || new.title,
    '/student/courses/' || new.course_id::text
  from public.enrollments e
  where e.course_id = new.course_id
    and e.status = 'active';

  return new;
end $$;

drop trigger if exists on_announcement_created on public.announcements;
create trigger on_announcement_created
  after insert on public.announcements
  for each row execute function public.notify_course_announcement();

-- Notify active students when a new assignment is published in their course
create or replace function public.notify_assignment_created()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_course_title text;
begin
  select title into v_course_title from public.courses where id = new.course_id;

  insert into public.notifications (user_id, type, message, link)
  select
    e.student_id,
    'assignment_created',
    'New assignment in ' || coalesce(v_course_title, 'your course') || ': ' || new.title,
    '/student/assignments/' || new.id::text
  from public.enrollments e
  where e.course_id = new.course_id
    and e.status = 'active';

  return new;
end $$;

drop trigger if exists on_assignment_created on public.assignments;
create trigger on_assignment_created
  after insert on public.assignments
  for each row execute function public.notify_assignment_created();

-- Notify student when their submission is graded or grade is updated
create or replace function public.notify_submission_graded()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_title text;
  v_max numeric;
begin
  if new.score is not null and (old.score is distinct from new.score or old.graded_at is distinct from new.graded_at) then
    select title, coalesce(max_score, 100)
    into v_title, v_max
    from public.assignments
    where id = new.assignment_id;

    insert into public.notifications (user_id, type, message, link)
    values (
      new.student_id,
      'submission_graded',
      'Graded: ' || coalesce(v_title, 'Assignment') || ' (' || new.score::text || '/' || v_max::text || ')',
      '/student/assignments/' || new.assignment_id::text
    );
  end if;

  return new;
end $$;

drop trigger if exists on_submission_graded on public.submissions;
create trigger on_submission_graded
  after update of score, graded_at on public.submissions
  for each row execute function public.notify_submission_graded();

-- Notify student when an enrollment request is approved
create or replace function public.notify_enrollment_approved()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_course_title text;
begin
  if old.status = 'pending' and new.status = 'active' then
    select title into v_course_title from public.courses where id = new.course_id;

    insert into public.notifications (user_id, type, message, link)
    values (
      new.student_id,
      'enrollment_approved',
      'Your enrollment request for ' || coalesce(v_course_title, 'a course') || ' was approved!',
      '/student/courses/' || new.course_id::text
    );
  end if;

  return new;
end $$;

drop trigger if exists on_enrollment_approved on public.enrollments;
create trigger on_enrollment_approved
  after update of status on public.enrollments
  for each row execute function public.notify_enrollment_approved();

-- 3. Add announcements & notifications to Realtime publication if available
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array ['announcements', 'notifications'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

notify pgrst, 'reload schema';
