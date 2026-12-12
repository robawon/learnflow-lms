-- =====================================================================
--  04_dashboard_functions.sql  |  Live dashboard functions + Realtime setup
--  Corrected version: column names now match the LearnFlow tables, the Realtime
--  step skips tables that are already published, and execute rights are tightened.
--  Time windows ("today", "this week") use Africa/Addis_Ababa (UTC+3).
--  Each function is SECURITY DEFINER with search_path = public and checks the caller's role.
-- =====================================================================
-- 1. Student dashboard summary
create or replace function public.get_student_dashboard() returns jsonb language plpgsql security definer
set search_path = public as $$
declare v_uid uuid := auth.uid();
v_now timestamptz := now();
v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
v_week_start timestamptz := date_trunc('week', now() at time zone 'Africa/Addis_Ababa') at time zone 'Africa/Addis_Ababa';
v_next_deadline jsonb;
v_next_session jsonb;
v_week_minutes int := 0;
v_weekly_goal int := 600;
v_streak int := 0;
v_missed_count int := 0;
v_continue_learning jsonb;
v_new_grades int := 0;
v_pending_enrollments int := 0;
begin if v_uid is null
or not public.current_role_is('student') then raise exception 'Forbidden: student role required';
end if;
-- Next assignment deadline (not yet submitted)
select jsonb_build_object(
    'id',
    a.id,
    'title',
    a.title,
    'due_at',
    a.due_at,
    'course_title',
    c.title
  ) into v_next_deadline
from assignments a
  join courses c on c.id = a.course_id
  join enrollments e on e.course_id = c.id
  and e.student_id = v_uid
  and e.status = 'active'
where a.due_at >= v_now
  and not exists (
    select 1
    from submissions s
    where s.assignment_id = a.id
      and s.student_id = v_uid
  )
order by a.due_at asc
limit 1;
-- Next planned study session (column is method_id)
select jsonb_build_object(
    'id',
    ss.id,
    'title',
    ss.title,
    'planned_start',
    ss.planned_start,
    'planned_minutes',
    ss.planned_minutes,
    'method_name',
    sm.name
  ) into v_next_session
from study_sessions ss
  left join study_methods sm on sm.id = ss.method_id
where ss.student_id = v_uid
  and ss.status = 'planned'
  and ss.planned_start >= v_now
order by ss.planned_start asc
limit 1;
-- Study minutes this week
select coalesce(sum(actual_minutes), 0)::int into v_week_minutes
from study_sessions
where student_id = v_uid
  and status in ('completed', 'partial')
  and planned_start >= v_week_start;
-- Weekly goal from planner_preferences (column is weekly_goal_min; default 600)
select coalesce(weekly_goal_min, 600)::int into v_weekly_goal
from planner_preferences
where student_id = v_uid;
-- Study streak: consecutive days with a completed or partial session
with study_days as (
  select distinct (planned_start at time zone 'Africa/Addis_Ababa')::date as d
  from study_sessions
  where student_id = v_uid
    and status in ('completed', 'partial')
),
numbered as (
  select d,
    v_today - d as diff
  from study_days
  where d <= v_today
)
select count(*)::int into v_streak
from (
    select d,
      diff,
      row_number() over (
        order by d desc
      ) - 1 as rn
    from numbered
  ) t
where diff = rn
  or (
    diff = rn + 1
    and not exists (
      select 1
      from study_days
      where d = v_today
    )
  );
-- Missed sessions: planned sessions whose end time has passed
select count(*)::int into v_missed_count
from study_sessions
where student_id = v_uid
  and status = 'planned'
  and (
    planned_start + (planned_minutes || ' minutes')::interval
  ) < v_now;
-- Continue learning: most recently joined active course and its completion
-- (enrollments column is enrolled_at)
select jsonb_build_object(
    'course_id',
    c.id,
    'course_title',
    c.title,
    'completed_lessons',
    (
      select count(*)::int
      from lesson_progress lp
        join lessons l on l.id = lp.lesson_id
        join course_modules cm on cm.id = l.module_id
      where cm.course_id = c.id
        and lp.student_id = v_uid
    ),
    'total_lessons',
    (
      select count(*)::int
      from lessons l
        join course_modules cm on cm.id = l.module_id
      where cm.course_id = c.id
    )
  ) into v_continue_learning
from enrollments e
  join courses c on c.id = e.course_id
where e.student_id = v_uid
  and e.status = 'active'
order by e.enrolled_at desc
limit 1;
-- New grades in the last 7 days
select count(*)::int into v_new_grades
from submissions
where student_id = v_uid
  and score is not null
  and graded_at >= (v_now - interval '7 days');
-- Pending enrollment requests
select count(*)::int into v_pending_enrollments
from enrollments
where student_id = v_uid
  and status = 'pending';
return jsonb_build_object(
  'next_deadline',
  v_next_deadline,
  'next_session',
  v_next_session,
  'week_minutes',
  v_week_minutes,
  'weekly_goal',
  coalesce(v_weekly_goal, 600),
  'streak_days',
  v_streak,
  'missed_sessions',
  v_missed_count,
  'continue_learning',
  v_continue_learning,
  'new_grades',
  v_new_grades,
  'pending_enrollments',
  v_pending_enrollments,
  'updated_at',
  v_now
);
end;
$$;
-- 2. Instructor dashboard summary
create or replace function public.get_instructor_dashboard() returns jsonb language plpgsql security definer
set search_path = public as $$
declare v_uid uuid := auth.uid();
v_now timestamptz := now();
v_waiting_grading int := 0;
v_pending_enrollments int := 0;
v_total_students int := 0;
v_late_submissions int := 0;
v_latest_avg_score numeric := null;
v_courses_by_status jsonb;
v_upcoming_deadlines jsonb;
begin if v_uid is null
or not public.current_role_is('instructor') then raise exception 'Forbidden: instructor role required';
end if;
-- Submissions waiting for grading
select count(*)::int into v_waiting_grading
from submissions s
  join assignments a on a.id = s.assignment_id
  join courses c on c.id = a.course_id
where c.instructor_id = v_uid
  and s.score is null;
-- Pending enrollment requests
select count(*)::int into v_pending_enrollments
from enrollments e
  join courses c on c.id = e.course_id
where c.instructor_id = v_uid
  and e.status = 'pending';
-- Total active enrolled students across the instructor's courses
select count(distinct e.student_id)::int into v_total_students
from enrollments e
  join courses c on c.id = e.course_id
where c.instructor_id = v_uid
  and e.status = 'active';
-- Late submissions
select count(*)::int into v_late_submissions
from submissions s
  join assignments a on a.id = s.assignment_id
  join courses c on c.id = a.course_id
where c.instructor_id = v_uid
  and s.submitted_at > a.due_at;
-- Average score of the most recently graded assignment
select round(avg(s.score)::numeric, 1) into v_latest_avg_score
from submissions s
where s.assignment_id = (
    select a.id
    from assignments a
      join courses c on c.id = a.course_id
      join submissions sub on sub.assignment_id = a.id
    where c.instructor_id = v_uid
      and sub.score is not null
    order by sub.graded_at desc
    limit 1
  )
  and s.score is not null;
-- Courses by status
select jsonb_build_object(
    'draft',
    count(*) filter (
      where status = 'draft'
    ),
    'published',
    count(*) filter (
      where status = 'published'
    ),
    'archived',
    count(*) filter (
      where status = 'archived'
    )
  ) into v_courses_by_status
from courses
where instructor_id = v_uid;
-- Upcoming assignment deadlines with "X of N submitted"
select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_upcoming_deadlines
from (
    select a.id,
      a.title,
      a.due_at,
      c.title as course_title,
      (
        select count(*)::int
        from submissions s
        where s.assignment_id = a.id
      ) as submitted_count,
      (
        select count(*)::int
        from enrollments e
        where e.course_id = c.id
          and e.status = 'active'
      ) as total_students
    from assignments a
      join courses c on c.id = a.course_id
    where c.instructor_id = v_uid
      and a.due_at >= v_now
    order by a.due_at asc
    limit 3
  ) t;
return jsonb_build_object(
  'waiting_grading',
  v_waiting_grading,
  'pending_enrollments',
  v_pending_enrollments,
  'total_students',
  v_total_students,
  'late_submissions',
  v_late_submissions,
  'latest_avg_score',
  v_latest_avg_score,
  'courses_by_status',
  v_courses_by_status,
  'upcoming_deadlines',
  v_upcoming_deadlines,
  'updated_at',
  v_now
);
end;
$$;
-- 3. Admin dashboard summary
create or replace function public.get_admin_dashboard() returns jsonb language plpgsql security definer
set search_path = public as $$
declare v_uid uuid := auth.uid();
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
begin if v_uid is null
or not public.current_role_is('admin') then raise exception 'Forbidden: admin role required';
end if;
select jsonb_build_object(
    'student',
    count(*) filter (
      where role = 'student'
    ),
    'instructor',
    count(*) filter (
      where role = 'instructor'
    ),
    'admin',
    count(*) filter (
      where role = 'admin'
    )
  ) into v_users_by_role
from profiles;
select count(*)::int into v_new_signups_week
from profiles
where created_at >= v_week_start;
select count(*)::int into v_suspended_accounts
from profiles
where status = 'suspended';
select jsonb_build_object(
    'draft',
    count(*) filter (
      where status = 'draft'
    ),
    'published',
    count(*) filter (
      where status = 'published'
    ),
    'archived',
    count(*) filter (
      where status = 'archived'
    )
  ) into v_courses_by_status
from courses;
select count(*)::int into v_active_enrollments
from enrollments
where status = 'active';
select count(*)::int into v_pending_enrollments
from enrollments
where status = 'pending';
select count(*)::int into v_submissions_today
from submissions
where submitted_at >= v_today_start;
select count(*)::int into v_sessions_today
from study_sessions
where status in ('completed', 'partial')
  and planned_start >= v_today_start;
select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_recent_signups
from (
    select id,
      full_name,
      email,
      role,
      status,
      created_at
    from profiles
    order by created_at desc
    limit 5
  ) t;
return jsonb_build_object(
  'users_by_role',
  v_users_by_role,
  'new_signups_week',
  v_new_signups_week,
  'suspended_accounts',
  v_suspended_accounts,
  'courses_by_status',
  v_courses_by_status,
  'active_enrollments',
  v_active_enrollments,
  'pending_enrollments',
  v_pending_enrollments,
  'submissions_today',
  v_submissions_today,
  'sessions_today',
  v_sessions_today,
  'recent_signups',
  v_recent_signups,
  'updated_at',
  v_now
);
end;
$$;
-- Only logged-in users may call these functions (each one also checks the role itself).
revoke execute on function public.get_student_dashboard()
from public,
  anon;
revoke execute on function public.get_instructor_dashboard()
from public,
  anon;
revoke execute on function public.get_admin_dashboard()
from public,
  anon;
grant execute on function public.get_student_dashboard() to authenticated;
grant execute on function public.get_instructor_dashboard() to authenticated;
grant execute on function public.get_admin_dashboard() to authenticated;
-- Realtime: add each table to the publication only if it is not already there,
-- so re-running this file never fails.
do $$
declare t text;
begin if exists (
  select 1
  from pg_publication
  where pubname = 'supabase_realtime'
) then foreach t in array array ['assignments','submissions','enrollments','study_sessions','lesson_progress','courses','profiles'] loop if not exists (
  select 1
  from pg_publication_tables
  where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename = t
) then execute format(
  'alter publication supabase_realtime add table public.%I',
  t
);
end if;
end loop;
end if;
end $$;
-- Tell Supabase's API layer to notice the new functions right away.
notify pgrst,
'reload schema';