-- =====================================================================
--  11_study_streaks.sql  |  Student study streak & weekly goal progress
--  Adds SECURITY DEFINER RPC get_my_study_progress() using existing
--  study_sessions and planner_preferences tables (no new tables).
--  Weeks are Monday-Sunday approximated in UTC.
-- =====================================================================

create or replace function public.get_my_study_progress()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_week_start date := date_trunc('week', now() at time zone 'utc')::date;
  v_week_end date := v_week_start + 6;
  v_current_streak int := 0;
  v_longest_streak int := 0;
  v_minutes_this_week int := 0;
  v_weekly_goal int := 600;
  v_last_7_days jsonb := '[]'::jsonb;
  v_has_today boolean := false;
begin
  if v_uid is null or not public.current_role_is('student') then
    raise exception 'Forbidden: student role required';
  end if;

  -- Weekly goal from planner_preferences (default 600 min when unset or row missing).
  select nullif(weekly_goal_min, 0)::int
    into v_weekly_goal
  from public.planner_preferences
  where student_id = v_uid;

  if v_weekly_goal is null or v_weekly_goal <= 0 then
    v_weekly_goal := 600;
  end if;

  -- Total study minutes in the current UTC Monday-Sunday week.
  select coalesce(sum(greatest(coalesce(actual_minutes, 0), 0)), 0)::int
    into v_minutes_this_week
  from public.study_sessions
  where student_id = v_uid
    and status in ('completed', 'partial')
    and (planned_start at time zone 'utc')::date between v_week_start and v_week_end;

  -- Distinct UTC study days up to today (completed or partial sessions only).
  select exists (
    select 1
    from public.study_sessions
    where student_id = v_uid
      and status in ('completed', 'partial')
      and (planned_start at time zone 'utc')::date = v_today
  ) into v_has_today;

  -- Current streak: consecutive days ending today, or ending yesterday if today is not studied yet.
  with study_days as (
    select distinct (planned_start at time zone 'utc')::date as d
    from public.study_sessions
    where student_id = v_uid
      and status in ('completed', 'partial')
      and (planned_start at time zone 'utc')::date <= v_today
  ),
  ordered as (
    select
      d,
      (v_today - d) as diff,
      row_number() over (order by d desc)::int - 1 as rn
    from study_days
  )
  select count(*)::int
    into v_current_streak
  from ordered
  where (v_has_today and diff = rn)
     or (not v_has_today and diff = rn + 1);

  -- Longest streak across all distinct study days up to today (gaps-and-islands).
  with study_days as (
    select distinct (planned_start at time zone 'utc')::date as d
    from public.study_sessions
    where student_id = v_uid
      and status in ('completed', 'partial')
      and (planned_start at time zone 'utc')::date <= v_today
  ),
  islands as (
    select
      d,
      d - row_number() over (order by d asc)::int as grp
    from study_days
  ),
  runs as (
    select count(*)::int as run_len
    from islands
    group by grp
  )
  select coalesce(max(run_len), 0)::int
    into v_longest_streak
  from runs;

  -- Last 7 UTC days (oldest -> newest) with daily total minutes.
  with days as (
    select generate_series(v_today - 6, v_today, interval '1 day')::date as d
  ),
  daily_totals as (
    select
      (planned_start at time zone 'utc')::date as d,
      coalesce(sum(greatest(coalesce(actual_minutes, 0), 0)), 0)::int as minutes
    from public.study_sessions
    where student_id = v_uid
      and status in ('completed', 'partial')
      and (planned_start at time zone 'utc')::date between (v_today - 6) and v_today
    group by 1
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(days.d, 'YYYY-MM-DD'),
        'minutes', coalesce(daily_totals.minutes, 0)
      )
      order by days.d asc
    ),
    '[]'::jsonb
  )
    into v_last_7_days
  from days
  left join daily_totals on daily_totals.d = days.d;

  return jsonb_build_object(
    'current_streak_days', v_current_streak,
    'longest_streak_days', v_longest_streak,
    'minutes_this_week', v_minutes_this_week,
    'weekly_goal_minutes', v_weekly_goal,
    'last_7_days', v_last_7_days
  );
end;
$$;

revoke execute on function public.get_my_study_progress() from public, anon;
grant execute on function public.get_my_study_progress() to authenticated;

notify pgrst, 'reload schema';
