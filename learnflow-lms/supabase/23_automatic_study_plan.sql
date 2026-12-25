-- =====================================================================
--  23_automatic_study_plan.sql
--  Run AFTER 22_quiz_engine_and_security.sql.
--  Phase 6: Automatic Study Plan & Privacy-Safe Aggregated Adherence
--    - Adds lessons.est_minutes for workload estimation
--    - Adds study_plans and plan_jobs tables (student-own RLS)
--    - Extends study_sessions with plan_id, lesson_id, quiz_id,
--      auto_generated, and student_edited flags so regeneration never
--      overwrites completed, manual, or student-edited sessions
--    - Adds SECURITY DEFINER RPCs returning ONLY aggregated study-plan
--      adherence to instructors, department heads, and admins (never
--      exposing individual students' private schedules, notes, or titles)
-- =====================================================================

-- ---------- 1. SCHEMA ADDITIONS ----------

alter table public.lessons
  add column if not exists est_minutes int
    check (est_minutes is null or (est_minutes >= 5 and est_minutes <= 600));

create table if not exists public.study_plans (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references public.profiles(id) on delete cascade,
  title          text not null default 'My Study Plan',
  horizon_days   int not null default 14 check (horizon_days between 3 and 60),
  daily_cap_min  int not null default 180 check (daily_cap_min between 30 and 720),
  status         text not null default 'active' check (status in ('active', 'archived')),
  summary        jsonb not null default '{}'::jsonb,
  generated_at   timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists idx_study_plans_student_status
  on public.study_plans (student_id, status, generated_at desc);

alter table public.study_plans enable row level security;

create table if not exists public.plan_jobs (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references public.profiles(id) on delete cascade,
  plan_id        uuid references public.study_plans(id) on delete set null,
  trigger_reason text not null default 'manual'
    check (trigger_reason in ('manual', 'regenerate', 'enrollment_change', 'deadline_change')),
  status         text not null default 'pending'
    check (status in ('pending', 'processing', 'completed', 'failed')),
  options        jsonb not null default '{}'::jsonb,
  result         jsonb not null default '{}'::jsonb,
  error_message  text,
  created_at     timestamptz not null default now(),
  started_at     timestamptz,
  completed_at   timestamptz
);

create index if not exists idx_plan_jobs_student_created
  on public.plan_jobs (student_id, created_at desc);

alter table public.plan_jobs enable row level security;

alter table public.study_sessions
  add column if not exists plan_id uuid references public.study_plans(id) on delete set null,
  add column if not exists lesson_id uuid references public.lessons(id) on delete set null,
  add column if not exists quiz_id uuid references public.quizzes(id) on delete set null,
  add column if not exists auto_generated boolean not null default false,
  add column if not exists student_edited boolean not null default false;

create index if not exists idx_study_sessions_plan_flags
  on public.study_sessions (student_id, plan_id, auto_generated, student_edited, planned_start);

-- ---------- 2. STUDENT-OWN RLS ----------

drop policy if exists "study_plans own" on public.study_plans;
create policy "study_plans own" on public.study_plans
  for all
  using (student_id = auth.uid())
  with check (student_id = auth.uid());

drop policy if exists "plan_jobs own" on public.plan_jobs;
create policy "plan_jobs own" on public.plan_jobs
  for all
  using (student_id = auth.uid())
  with check (student_id = auth.uid());

-- ---------- 3. PRIVACY-SAFE AGGREGATED ADHERENCE RPCs ----------

-- Course-level aggregate study adherence for instructor / co-instructor / dept head / admin.
-- NEVER exposes individual student names, IDs, session titles, notes, or schedules.
create or replace function public.get_course_study_adherence(p_course_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_enrolled int := 0;
  v_with_plan int := 0;
  v_active_7d int := 0;
  v_planned_30d int := 0;
  v_completed_30d int := 0;
  v_missed_30d int := 0;
  v_minutes_7d numeric := 0;
  v_adherence numeric := null;
  v_avg_min_7d numeric := 0;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  if not (
    public.owns_course(p_course_id)
    or public.is_department_head_of_course(p_course_id)
    or public.current_role_is('admin')
  ) then
    raise exception 'Forbidden';
  end if;

  select count(distinct e.student_id)
  into v_enrolled
  from public.enrollments e
  where e.course_id = p_course_id
    and e.status in ('active', 'completed');

  -- Suppress cohort counts when fewer than 3 students to protect individual privacy.
  if v_enrolled < 3 then
    return jsonb_build_object(
      'scope', 'course',
      'enrolled_students', v_enrolled,
      'privacy_suppressed', true,
      'students_with_active_plan', 0,
      'students_with_sessions_7d', 0,
      'planned_sessions_30d', 0,
      'completed_sessions_30d', 0,
      'missed_sessions_30d', 0,
      'adherence_percent', null,
      'avg_actual_minutes_per_student_7d', 0
    );
  end if;

  select count(distinct sp.student_id)
  into v_with_plan
  from public.study_plans sp
  join public.enrollments e on e.student_id = sp.student_id
  where e.course_id = p_course_id
    and e.status in ('active', 'completed')
    and sp.status = 'active';

  select
    count(distinct ss.student_id) filter (where ss.planned_start >= now() - interval '7 days'),
    count(*) filter (where ss.planned_start >= now() - interval '30 days' and ss.status in ('planned', 'in_progress', 'completed', 'partial', 'missed')),
    count(*) filter (where ss.planned_start >= now() - interval '30 days' and ss.status in ('completed', 'partial')),
    count(*) filter (
      where ss.planned_start >= now() - interval '30 days'
        and (ss.status = 'missed' or (ss.status = 'planned' and ss.planned_start + make_interval(mins => ss.planned_minutes) < now()))
    ),
    coalesce(sum(coalesce(ss.actual_minutes, ss.planned_minutes)) filter (
      where ss.planned_start >= now() - interval '7 days' and ss.status in ('completed', 'partial')
    ), 0)
  into v_active_7d, v_planned_30d, v_completed_30d, v_missed_30d, v_minutes_7d
  from public.study_sessions ss
  join public.enrollments e on e.student_id = ss.student_id
  where e.course_id = p_course_id
    and e.status in ('active', 'completed')
    and (ss.course_id = p_course_id or ss.course_id is null);

  if (v_completed_30d + v_missed_30d) > 0 then
    v_adherence := round((v_completed_30d::numeric / (v_completed_30d + v_missed_30d)::numeric) * 100, 1);
  end if;

  if v_enrolled > 0 then
    v_avg_min_7d := round(v_minutes_7d / v_enrolled::numeric, 0);
  end if;

  return jsonb_build_object(
    'scope', 'course',
    'enrolled_students', v_enrolled,
    'privacy_suppressed', false,
    'students_with_active_plan', v_with_plan,
    'students_with_sessions_7d', v_active_7d,
    'planned_sessions_30d', v_planned_30d,
    'completed_sessions_30d', v_completed_30d,
    'missed_sessions_30d', v_missed_30d,
    'adherence_percent', v_adherence,
    'avg_actual_minutes_per_student_7d', v_avg_min_7d
  );
end;
$$;

revoke execute on function public.get_course_study_adherence(uuid) from public, anon;
grant execute on function public.get_course_study_adherence(uuid) to authenticated;

-- Department-level aggregate study adherence for department head (own dept) or admin.
create or replace function public.get_department_study_adherence(p_department_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_dept_id uuid;
  v_students int := 0;
  v_with_plan int := 0;
  v_active_7d int := 0;
  v_planned_30d int := 0;
  v_completed_30d int := 0;
  v_missed_30d int := 0;
  v_minutes_7d numeric := 0;
  v_adherence numeric := null;
  v_avg_min_7d numeric := 0;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if v_profile.role = 'admin' then
    v_dept_id := p_department_id;
  elsif v_profile.role = 'department_head' then
    if v_profile.department_id is null then
      raise exception 'Department not assigned';
    end if;
    if p_department_id is not null and p_department_id <> v_profile.department_id then
      raise exception 'Forbidden';
    end if;
    v_dept_id := v_profile.department_id;
  else
    raise exception 'Forbidden';
  end if;

  select count(*) into v_students
  from public.profiles p
  where p.role = 'student'
    and p.status = 'active'
    and (v_dept_id is null or p.department_id = v_dept_id);

  if v_students < 3 then
    return jsonb_build_object(
      'scope', 'department',
      'enrolled_students', v_students,
      'privacy_suppressed', true,
      'students_with_active_plan', 0,
      'students_with_sessions_7d', 0,
      'planned_sessions_30d', 0,
      'completed_sessions_30d', 0,
      'missed_sessions_30d', 0,
      'adherence_percent', null,
      'avg_actual_minutes_per_student_7d', 0
    );
  end if;

  select count(distinct sp.student_id)
  into v_with_plan
  from public.study_plans sp
  join public.profiles p on p.id = sp.student_id
  where p.role = 'student'
    and p.status = 'active'
    and (v_dept_id is null or p.department_id = v_dept_id)
    and sp.status = 'active';

  select
    count(distinct ss.student_id) filter (where ss.planned_start >= now() - interval '7 days'),
    count(*) filter (where ss.planned_start >= now() - interval '30 days' and ss.status in ('planned', 'in_progress', 'completed', 'partial', 'missed')),
    count(*) filter (where ss.planned_start >= now() - interval '30 days' and ss.status in ('completed', 'partial')),
    count(*) filter (
      where ss.planned_start >= now() - interval '30 days'
        and (ss.status = 'missed' or (ss.status = 'planned' and ss.planned_start + make_interval(mins => ss.planned_minutes) < now()))
    ),
    coalesce(sum(coalesce(ss.actual_minutes, ss.planned_minutes)) filter (
      where ss.planned_start >= now() - interval '7 days' and ss.status in ('completed', 'partial')
    ), 0)
  into v_active_7d, v_planned_30d, v_completed_30d, v_missed_30d, v_minutes_7d
  from public.study_sessions ss
  join public.profiles p on p.id = ss.student_id
  where p.role = 'student'
    and p.status = 'active'
    and (v_dept_id is null or p.department_id = v_dept_id);

  if (v_completed_30d + v_missed_30d) > 0 then
    v_adherence := round((v_completed_30d::numeric / (v_completed_30d + v_missed_30d)::numeric) * 100, 1);
  end if;

  if v_students > 0 then
    v_avg_min_7d := round(v_minutes_7d / v_students::numeric, 0);
  end if;

  return jsonb_build_object(
    'scope', 'department',
    'enrolled_students', v_students,
    'privacy_suppressed', false,
    'students_with_active_plan', v_with_plan,
    'students_with_sessions_7d', v_active_7d,
    'planned_sessions_30d', v_planned_30d,
    'completed_sessions_30d', v_completed_30d,
    'missed_sessions_30d', v_missed_30d,
    'adherence_percent', v_adherence,
    'avg_actual_minutes_per_student_7d', v_avg_min_7d
  );
end;
$$;

revoke execute on function public.get_department_study_adherence(uuid) from public, anon;
grant execute on function public.get_department_study_adherence(uuid) to authenticated;

notify pgrst, 'reload schema';
