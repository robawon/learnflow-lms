-- =====================================================================
--  22_quiz_engine_and_security.sql
--  Run AFTER 21_department_assignments_and_rls.sql.
--  Phase 5: Online Quiz & Exam Engine + Answer-Key Security Lockdown
--    - Drops student direct read policies on quiz_questions & quiz_options
--      so answer keys (is_correct, answer_key, explanation) are NEVER
--      readable via direct Supabase table queries.
--    - Extends quizzes, quiz_questions, quiz_attempts, quiz_answers to
--      support 7 question types, random pools, deterministic shuffle,
--      server-authoritative timers, autosave, manual grading, and regrade.
--    - Adds quiz_accommodations and quiz_integrity_events tables with RLS.
--    - Adds SECURITY DEFINER RPCs for safe student delivery, autosave,
--      grading, integrity logging, manual grading, and regrading.
--    - Grants department heads read-only access inside their department.
--    - Publishes quiz_attempts and quiz_integrity_events to Realtime.
-- =====================================================================

-- ---------- 1. SCHEMA EXTENSIONS ----------

alter table public.quizzes
  add column if not exists description text,
  add column if not exists instructions text,
  add column if not exists pool_size int check (pool_size is null or pool_size >= 1),
  add column if not exists show_results_mode text not null default 'immediately'
    check (show_results_mode in ('immediately', 'after_due', 'manual')),
  add column if not exists shuffle_options boolean not null default true,
  add column if not exists require_fullscreen boolean not null default false,
  add column if not exists track_integrity boolean not null default false,
  add column if not exists results_released_at timestamptz;

alter table public.quiz_questions
  add column if not exists question_type text not null default 'single_choice'
    check (question_type in (
      'single_choice',
      'multi_select',
      'true_false',
      'short_answer',
      'numeric',
      'essay',
      'matching'
    )),
  add column if not exists points numeric not null default 1 check (points >= 0),
  add column if not exists explanation text,
  add column if not exists answer_key jsonb not null default '{}'::jsonb,
  add column if not exists topic text,
  add column if not exists difficulty text not null default 'medium'
    check (difficulty in ('easy', 'medium', 'hard'));

alter table public.quiz_attempts
  add column if not exists expires_at timestamptz,
  add column if not exists question_order jsonb not null default '[]'::jsonb,
  add column if not exists option_order jsonb not null default '{}'::jsonb,
  add column if not exists auto_score numeric,
  add column if not exists manual_score numeric,
  add column if not exists earned_points numeric,
  add column if not exists total_points numeric,
  add column if not exists grading_status text not null default 'in_progress'
    check (grading_status in ('in_progress', 'submitted', 'needs_grading', 'graded')),
  add column if not exists integrity_count int not null default 0,
  add column if not exists submitted_reason text,
  add column if not exists extra_minutes_applied int not null default 0;

-- Backfill existing finished attempts so status reflects legacy data cleanly.
update public.quiz_attempts
set grading_status = 'graded'
where finished_at is not null
  and grading_status = 'in_progress';

alter table public.quiz_answers
  add column if not exists response_json jsonb not null default '{}'::jsonb,
  add column if not exists is_correct boolean,
  add column if not exists earned_points numeric,
  add column if not exists max_points numeric,
  add column if not exists feedback text,
  add column if not exists needs_manual_grade boolean not null default false,
  add column if not exists graded_by uuid references public.profiles(id) on delete set null,
  add column if not exists graded_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

-- Backfill response_json for legacy single-choice answers.
update public.quiz_answers
set response_json = jsonb_build_object('option_id', option_id)
where option_id is not null
  and (response_json is null or response_json = '{}'::jsonb);

-- ---------- 2. ACCOMMODATIONS & INTEGRITY EVENTS TABLES ----------

create table if not exists public.quiz_accommodations (
  quiz_id         uuid not null references public.quizzes(id) on delete cascade,
  student_id      uuid not null references public.profiles(id) on delete cascade,
  extra_minutes   int not null default 0 check (extra_minutes >= 0 and extra_minutes <= 360),
  extra_attempts  int not null default 0 check (extra_attempts >= 0 and extra_attempts <= 20),
  extended_due_at timestamptz,
  note            text,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  primary key (quiz_id, student_id)
);

alter table public.quiz_accommodations enable row level security;

create table if not exists public.quiz_integrity_events (
  id         uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  event_type text not null check (event_type in (
    'tab_hidden',
    'window_blur',
    'copy',
    'paste',
    'fullscreen_exit'
  )),
  metadata   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_quiz_integrity_attempt_created
  on public.quiz_integrity_events (attempt_id, created_at desc);

create index if not exists idx_quiz_attempts_quiz_status
  on public.quiz_attempts (quiz_id, grading_status, started_at desc);

create index if not exists idx_quiz_attempts_student_quiz
  on public.quiz_attempts (student_id, quiz_id, started_at desc);

alter table public.quiz_integrity_events enable row level security;

-- ---------- 3. RLS LOCKDOWN (HIDE ANSWER KEYS FROM STUDENTS!) ----------

-- Quizzes: owners/co-instructors full access, dept heads read-only, enrolled students read metadata.
drop policy if exists "quizzes owner" on public.quizzes;
create policy "quizzes owner" on public.quizzes
  for all
  using (public.owns_course(course_id))
  with check (public.owns_course(course_id));

drop policy if exists "quizzes dept head read" on public.quizzes;
create policy "quizzes dept head read" on public.quizzes
  for select using (public.is_department_head_of_course(course_id));

drop policy if exists "quizzes enrolled read" on public.quizzes;
create policy "quizzes enrolled read" on public.quizzes
  for select using (public.is_enrolled(course_id));

-- Quiz questions: STRICTLY NO direct student read (prevents answer_key / explanation leaks).
drop policy if exists "quiz_questions enrolled read" on public.quiz_questions;
drop policy if exists "quiz_questions owner" on public.quiz_questions;
create policy "quiz_questions owner" on public.quiz_questions
  for all
  using (public.owns_course(public.course_of_quiz(quiz_id)))
  with check (public.owns_course(public.course_of_quiz(quiz_id)));

drop policy if exists "quiz_questions dept head read" on public.quiz_questions;
create policy "quiz_questions dept head read" on public.quiz_questions
  for select using (public.is_department_head_of_course(public.course_of_quiz(quiz_id)));

-- Quiz options: STRICTLY NO direct student read (prevents is_correct leaks!).
drop policy if exists "quiz_options enrolled read" on public.quiz_options;
drop policy if exists "quiz_options owner" on public.quiz_options;
create policy "quiz_options owner" on public.quiz_options
  for all
  using (public.owns_course(public.course_of_quiz_question(question_id)))
  with check (public.owns_course(public.course_of_quiz_question(question_id)));

drop policy if exists "quiz_options dept head read" on public.quiz_options;
create policy "quiz_options dept head read" on public.quiz_options
  for select using (public.is_department_head_of_course(public.course_of_quiz_question(question_id)));

-- Quiz attempts: student reads own; writes go strictly via SECURITY DEFINER RPCs.
drop policy if exists "quiz_attempts student insert" on public.quiz_attempts;
drop policy if exists "quiz_attempts student read" on public.quiz_attempts;
create policy "quiz_attempts student read" on public.quiz_attempts
  for select using (student_id = auth.uid());

drop policy if exists "quiz_attempts owner read" on public.quiz_attempts;
create policy "quiz_attempts owner read" on public.quiz_attempts
  for select using (public.owns_course(public.course_of_quiz(quiz_id)));

drop policy if exists "quiz_attempts owner update" on public.quiz_attempts;
create policy "quiz_attempts owner update" on public.quiz_attempts
  for update
  using (public.owns_course(public.course_of_quiz(quiz_id)))
  with check (public.owns_course(public.course_of_quiz(quiz_id)));

drop policy if exists "quiz_attempts dept head read" on public.quiz_attempts;
create policy "quiz_attempts dept head read" on public.quiz_attempts
  for select using (public.is_department_head_of_course(public.course_of_quiz(quiz_id)));

-- Quiz answers: student reads own; writes go strictly via save_quiz_answer / submit_quiz_attempt RPCs.
drop policy if exists "quiz_answers student write" on public.quiz_answers;
drop policy if exists "quiz_answers student read" on public.quiz_answers;
create policy "quiz_answers student read" on public.quiz_answers
  for select using (
    exists (
      select 1
      from public.quiz_attempts a
      join public.quizzes q on q.id = a.quiz_id
      where a.id = attempt_id
        and a.student_id = auth.uid()
        and (
          a.finished_at is null
          or q.show_results_mode = 'immediately'
          or (q.show_results_mode = 'after_due' and q.due_at is not null and now() > q.due_at)
          or (q.show_results_mode = 'manual' and q.results_released_at is not null)
        )
    )
  );

drop policy if exists "quiz_answers owner read" on public.quiz_answers;
create policy "quiz_answers owner read" on public.quiz_answers
  for select using (
    public.owns_course(public.course_of_quiz(public.quiz_of_attempt(attempt_id)))
  );

drop policy if exists "quiz_answers owner update" on public.quiz_answers;
create policy "quiz_answers owner update" on public.quiz_answers
  for update
  using (public.owns_course(public.course_of_quiz(public.quiz_of_attempt(attempt_id))))
  with check (public.owns_course(public.course_of_quiz(public.quiz_of_attempt(attempt_id))));

drop policy if exists "quiz_answers dept head read" on public.quiz_answers;
create policy "quiz_answers dept head read" on public.quiz_answers
  for select using (
    public.is_department_head_of_course(public.course_of_quiz(public.quiz_of_attempt(attempt_id)))
  );

-- Quiz accommodations: staff full access, dept head read-only, student reads own.
drop policy if exists "quiz_accommodations owner" on public.quiz_accommodations;
create policy "quiz_accommodations owner" on public.quiz_accommodations
  for all
  using (public.owns_course(public.course_of_quiz(quiz_id)))
  with check (public.owns_course(public.course_of_quiz(quiz_id)));

drop policy if exists "quiz_accommodations dept head read" on public.quiz_accommodations;
create policy "quiz_accommodations dept head read" on public.quiz_accommodations
  for select using (public.is_department_head_of_course(public.course_of_quiz(quiz_id)));

drop policy if exists "quiz_accommodations student read" on public.quiz_accommodations;
create policy "quiz_accommodations student read" on public.quiz_accommodations
  for select using (student_id = auth.uid());

-- Quiz integrity events: staff & dept heads read; writes go via log_quiz_integrity_event RPC.
drop policy if exists "quiz_integrity_events owner read" on public.quiz_integrity_events;
create policy "quiz_integrity_events owner read" on public.quiz_integrity_events
  for select using (
    public.owns_course(public.course_of_quiz(public.quiz_of_attempt(attempt_id)))
  );

drop policy if exists "quiz_integrity_events dept head read" on public.quiz_integrity_events;
create policy "quiz_integrity_events dept head read" on public.quiz_integrity_events
  for select using (
    public.is_department_head_of_course(public.course_of_quiz(public.quiz_of_attempt(attempt_id)))
  );

-- ---------- 4. INTERNAL GRADING HELPER ----------

create or replace function public._grade_single_quiz_answer(
  p_question public.quiz_questions,
  p_option_id uuid,
  p_response_json jsonb
)
returns table (
  is_correct boolean,
  earned_points numeric,
  needs_manual_grade boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_points numeric := coalesce(p_question.points, 1);
  v_resp jsonb := coalesce(p_response_json, '{}'::jsonb);
  v_type text := coalesce(p_question.question_type, 'single_choice');
  v_key jsonb := coalesce(p_question.answer_key, '{}'::jsonb);
  v_chosen_oid uuid;
  v_correct_ids uuid[];
  v_selected_ids uuid[];
  v_correct_selected int := 0;
  v_wrong_selected int := 0;
  v_total_correct int := 0;
  v_text text;
  v_norm_text text;
  v_case_sensitive boolean;
  v_match_mode text;
  v_accepted jsonb;
  v_acc_item text;
  v_norm_acc text;
  v_matched boolean := false;
  v_num_val numeric;
  v_target_num numeric;
  v_tol numeric;
  v_pairs jsonb;
  v_pair jsonb;
  v_total_pairs int := 0;
  v_correct_pairs int := 0;
  v_student_matches jsonb;
  v_left text;
  v_right text;
begin
  -- single_choice or true_false backed by quiz_options
  if v_type in ('single_choice', 'true_false') then
    v_chosen_oid := coalesce(
      p_option_id,
      nullif(v_resp->>'option_id', '')::uuid
    );
    if v_chosen_oid is not null then
      select coalesce(qo.is_correct, false) into v_matched
      from public.quiz_options qo
      where qo.id = v_chosen_oid and qo.question_id = p_question.id;
      return query select coalesce(v_matched, false), case when coalesce(v_matched, false) then v_points else 0 end, false;
      return;
    end if;

    -- Fallback for true_false stored purely in answer_key.value
    if v_type = 'true_false' and (v_key ? 'value') and (v_resp ? 'value') then
      v_matched := lower(v_resp->>'value') = lower(v_key->>'value');
      return query select v_matched, case when v_matched then v_points else 0 end, false;
      return;
    end if;

    return query select false, 0::numeric, false;
    return;
  end if;

  -- multi_select with partial credit clamped to [0, points]
  if v_type = 'multi_select' then
    select array_agg(id) into v_correct_ids
    from public.quiz_options
    where question_id = p_question.id and is_correct = true;

    v_total_correct := coalesce(array_length(v_correct_ids, 1), 0);
    if v_total_correct = 0 then
      return query select false, 0::numeric, true;
      return;
    end if;

    select array_agg(distinct x::uuid) into v_selected_ids
    from jsonb_array_elements_text(coalesce(v_resp->'option_ids', '[]'::jsonb)) as t(x)
    where x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

    if v_selected_ids is null or array_length(v_selected_ids, 1) is null then
      return query select false, 0::numeric, false;
      return;
    end if;

    select
      count(*) filter (where qo.is_correct = true),
      count(*) filter (where qo.is_correct = false)
    into v_correct_selected, v_wrong_selected
    from public.quiz_options qo
    where qo.question_id = p_question.id
      and qo.id = any(v_selected_ids);

    if v_correct_selected = v_total_correct and v_wrong_selected = 0 then
      return query select true, v_points, false;
    else
      return query select
        false,
        round(greatest(0::numeric, ((v_correct_selected - v_wrong_selected)::numeric / v_total_correct::numeric) * v_points), 2),
        false;
    end if;
    return;
  end if;

  -- short_answer
  if v_type = 'short_answer' then
    v_text := trim(coalesce(v_resp->>'text', ''));
    v_accepted := coalesce(v_key->'accepted', '[]'::jsonb);

    if jsonb_typeof(v_accepted) <> 'array' or jsonb_array_length(v_accepted) = 0 then
      return query select null::boolean, null::numeric, true;
      return;
    end if;

    if v_text = '' then
      return query select false, 0::numeric, false;
      return;
    end if;

    v_case_sensitive := coalesce((v_key->>'case_sensitive')::boolean, false);
    v_match_mode := coalesce(v_key->>'match_mode', 'exact');
    v_norm_text := case when v_case_sensitive then v_text else lower(v_text) end;

    for v_acc_item in select jsonb_array_elements_text(v_accepted) loop
      v_norm_acc := trim(case when v_case_sensitive then v_acc_item else lower(v_acc_item) end);
      if v_norm_acc = '' then continue; end if;
      if v_match_mode = 'contains' then
        if position(v_norm_acc in v_norm_text) > 0 then
          v_matched := true;
          exit;
        end if;
      else
        if v_norm_text = v_norm_acc then
          v_matched := true;
          exit;
        end if;
      end if;
    end loop;

    return query select v_matched, case when v_matched then v_points else 0 end, false;
    return;
  end if;

  -- numeric (value +/- tolerance)
  if v_type = 'numeric' then
    if not (v_key ? 'value') or nullif(trim(coalesce(v_resp->>'value', '')), '') is null then
      return query select false, 0::numeric, false;
      return;
    end if;
    begin
      v_num_val := trim(v_resp->>'value')::numeric;
      v_target_num := (v_key->>'value')::numeric;
      v_tol := greatest(0::numeric, coalesce(nullif(v_key->>'tolerance', '')::numeric, 0));
      v_matched := abs(v_num_val - v_target_num) <= v_tol;
      return query select v_matched, case when v_matched then v_points else 0 end, false;
    exception when others then
      return query select false, 0::numeric, false;
    end;
    return;
  end if;

  -- matching (pair-by-pair partial credit)
  if v_type = 'matching' then
    v_pairs := coalesce(v_key->'pairs', '[]'::jsonb);
    v_student_matches := coalesce(v_resp->'matches', '{}'::jsonb);
    if jsonb_typeof(v_pairs) <> 'array' or jsonb_array_length(v_pairs) = 0 then
      return query select false, 0::numeric, true;
      return;
    end if;

    v_total_pairs := jsonb_array_length(v_pairs);
    for v_pair in select * from jsonb_array_elements(v_pairs) loop
      v_left := coalesce(v_pair->>'left', '');
      v_right := coalesce(v_pair->>'right', '');
      if v_left <> '' and trim(lower(coalesce(v_student_matches->>v_left, ''))) = trim(lower(v_right)) then
        v_correct_pairs := v_correct_pairs + 1;
      end if;
    end loop;

    return query select
      (v_correct_pairs = v_total_pairs),
      round((v_correct_pairs::numeric / v_total_pairs::numeric) * v_points, 2),
      false;
    return;
  end if;

  -- essay (always manual grading)
  return query select null::boolean, null::numeric, true;
exception when others then
  return query select false, 0::numeric, false;
end;
$$;

revoke all on function public._grade_single_quiz_answer(public.quiz_questions, uuid, jsonb) from public, anon, authenticated;

-- ---------- 5. INTERNAL RECOMPUTE HELPER ----------

create or replace function public._recompute_attempt_score(
  p_attempt_id uuid,
  p_finalize boolean default false,
  p_reason text default null
)
returns public.quiz_attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.quiz_attempts;
  v_quiz public.quizzes;
  v_order jsonb;
  v_total_points numeric := 0;
  v_earned_points numeric := 0;
  v_auto_points numeric := 0;
  v_manual_points numeric := 0;
  v_needs_manual int := 0;
  v_score numeric;
  v_passed boolean;
  v_status text;
begin
  select * into v_attempt from public.quiz_attempts where id = p_attempt_id for update;
  select * into v_quiz from public.quizzes where id = v_attempt.quiz_id;

  v_order := coalesce(v_attempt.question_order, '[]'::jsonb);

  if jsonb_typeof(v_order) = 'array' and jsonb_array_length(v_order) > 0 then
    select coalesce(sum(coalesce(qq.points, 1)), 0)
    into v_total_points
    from public.quiz_questions qq
    where qq.quiz_id = v_attempt.quiz_id
      and qq.id in (
        select x::uuid from jsonb_array_elements_text(v_order) as t(x)
        where x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      );
  else
    select coalesce(sum(coalesce(qq.points, 1)), 0)
    into v_total_points
    from public.quiz_questions qq
    where qq.quiz_id = v_attempt.quiz_id;
  end if;

  select
    coalesce(sum(coalesce(qa.earned_points, 0)), 0),
    coalesce(sum(coalesce(qa.earned_points, 0)) filter (where qa.graded_by is null and qa.needs_manual_grade = false), 0),
    coalesce(sum(coalesce(qa.earned_points, 0)) filter (where qa.graded_by is not null), 0),
    count(*) filter (where qa.needs_manual_grade = true and qa.graded_by is null)
  into v_earned_points, v_auto_points, v_manual_points, v_needs_manual
  from public.quiz_answers qa
  where qa.attempt_id = p_attempt_id;

  v_score := case
    when v_total_points > 0 then round((v_earned_points / v_total_points) * 100, 1)
    else 100
  end;

  v_status := case
    when v_needs_manual > 0 then 'needs_grading'
    else 'graded'
  end;

  v_passed := case
    when v_needs_manual > 0 then false
    else v_score >= coalesce(v_quiz.pass_score, 50)
  end;

  update public.quiz_attempts
  set
    total_points = v_total_points,
    earned_points = round(v_earned_points, 2),
    auto_score = round(v_auto_points, 2),
    manual_score = round(v_manual_points, 2),
    score = v_score,
    passed = v_passed,
    grading_status = v_status,
    finished_at = case when p_finalize then coalesce(finished_at, now()) else finished_at end,
    submitted_reason = coalesce(p_reason, submitted_reason)
  where id = p_attempt_id
  returning * into v_attempt;

  return v_attempt;
end;
$$;

revoke all on function public._recompute_attempt_score(uuid, boolean, text) from public, anon, authenticated;

-- ---------- 6. STUDENT-SAFE METADATA RPC ----------

create or replace function public.get_quiz_for_student(p_quiz_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_quiz public.quizzes;
  v_course record;
  v_accomm public.quiz_accommodations;
  v_qcount int := 0;
  v_total_points numeric := 0;
  v_attempts jsonb := '[]'::jsonb;
  v_effective_due timestamptz;
  v_effective_max int;
  v_effective_duration int;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if not found then
    raise exception 'Quiz not found';
  end if;

  if not public.is_enrolled(v_quiz.course_id) then
    raise exception 'You must be enrolled in this course to view this quiz';
  end if;

  select id, title, instructor_id into v_course
  from public.courses where id = v_quiz.course_id;

  select * into v_accomm
  from public.quiz_accommodations
  where quiz_id = p_quiz_id and student_id = v_uid;

  select count(*), coalesce(sum(coalesce(points, 1)), 0)
  into v_qcount, v_total_points
  from public.quiz_questions
  where quiz_id = p_quiz_id;

  v_effective_due := coalesce(v_accomm.extended_due_at, v_quiz.due_at);
  v_effective_max := coalesce(v_quiz.max_attempts, 1) + coalesce(v_accomm.extra_attempts, 0);
  v_effective_duration := case
    when v_quiz.duration_min is not null then v_quiz.duration_min + coalesce(v_accomm.extra_minutes, 0)
    else null
  end;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', qa.id,
      'quiz_id', qa.quiz_id,
      'student_id', qa.student_id,
      'score', qa.score,
      'passed', qa.passed,
      'started_at', qa.started_at,
      'finished_at', qa.finished_at,
      'expires_at', qa.expires_at,
      'grading_status', qa.grading_status,
      'earned_points', qa.earned_points,
      'total_points', qa.total_points,
      'integrity_count', qa.integrity_count,
      'extra_minutes_applied', qa.extra_minutes_applied
    ) order by qa.started_at desc
  ), '[]'::jsonb)
  into v_attempts
  from public.quiz_attempts qa
  where qa.quiz_id = p_quiz_id and qa.student_id = v_uid;

  return jsonb_build_object(
    'id', v_quiz.id,
    'course_id', v_quiz.course_id,
    'lesson_id', v_quiz.lesson_id,
    'title', v_quiz.title,
    'description', v_quiz.description,
    'instructions', v_quiz.instructions,
    'opens_at', v_quiz.opens_at,
    'due_at', v_effective_due,
    'duration_min', v_effective_duration,
    'pass_score', v_quiz.pass_score,
    'max_attempts', v_effective_max,
    'shuffle', v_quiz.shuffle,
    'shuffle_options', v_quiz.shuffle_options,
    'pool_size', v_quiz.pool_size,
    'show_results_mode', v_quiz.show_results_mode,
    'require_fullscreen', v_quiz.require_fullscreen,
    'track_integrity', v_quiz.track_integrity,
    'results_released_at', v_quiz.results_released_at,
    'question_count', case
      when v_quiz.pool_size is not null then least(v_quiz.pool_size, v_qcount)
      else v_qcount
    end,
    'total_points', v_total_points,
    'accommodation', case
      when v_accomm.quiz_id is not null then jsonb_build_object(
        'extra_minutes', v_accomm.extra_minutes,
        'extra_attempts', v_accomm.extra_attempts,
        'extended_due_at', v_accomm.extended_due_at
      )
      else null
    end,
    'courses', jsonb_build_object(
      'id', v_course.id,
      'title', v_course.title,
      'instructor_id', v_course.instructor_id
    ),
    'questions', '[]'::jsonb,
    'my_attempts', v_attempts
  );
end;
$$;

revoke execute on function public.get_quiz_for_student(uuid) from public, anon;
grant execute on function public.get_quiz_for_student(uuid) to authenticated;

-- ---------- 7. START / RESUME ATTEMPT RPC (POOL + DETERMINISTIC SHUFFLE + SERVER TIMER) ----------

create or replace function public.start_quiz_attempt(p_quiz_id uuid)
returns public.quiz_attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_quiz public.quizzes;
  v_accomm public.quiz_accommodations;
  v_existing public.quiz_attempts;
  v_attempts_count int;
  v_effective_due timestamptz;
  v_effective_max int;
  v_extra_min int := 0;
  v_expires timestamptz := null;
  v_q_ids uuid[];
  v_qid uuid;
  v_qtype text;
  v_opt_order jsonb := '{}'::jsonb;
  v_opts jsonb;
  v_right_items jsonb;
  v_created public.quiz_attempts;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if not found then
    raise exception 'Quiz not found';
  end if;

  if not public.is_enrolled(v_quiz.course_id) then
    raise exception 'You must be enrolled in this course to take this quiz';
  end if;

  select * into v_accomm
  from public.quiz_accommodations
  where quiz_id = p_quiz_id and student_id = v_uid;

  v_effective_due := coalesce(v_accomm.extended_due_at, v_quiz.due_at);
  v_effective_max := coalesce(v_quiz.max_attempts, 1) + coalesce(v_accomm.extra_attempts, 0);
  v_extra_min := coalesce(v_accomm.extra_minutes, 0);

  if v_quiz.opens_at is not null and now() < v_quiz.opens_at then
    raise exception 'This quiz has not opened yet';
  end if;

  -- Resume existing in-progress attempt if present
  select * into v_existing
  from public.quiz_attempts
  where quiz_id = p_quiz_id and student_id = v_uid and finished_at is null
  order by started_at desc
  limit 1;

  if found then
    return v_existing;
  end if;

  if v_effective_due is not null and now() > v_effective_due then
    raise exception 'This quiz due date has passed';
  end if;

  select count(*) into v_attempts_count
  from public.quiz_attempts
  where quiz_id = p_quiz_id and student_id = v_uid;

  if v_attempts_count >= v_effective_max then
    raise exception 'Maximum attempts reached for this quiz';
  end if;

  -- Select question pool and freeze deterministic order for this attempt
  if coalesce(v_quiz.shuffle, true) or v_quiz.pool_size is not null then
    if v_quiz.pool_size is not null then
      select array_agg(sub.id) into v_q_ids
      from (
        select qq.id
        from public.quiz_questions qq
        where qq.quiz_id = p_quiz_id
        order by random()
        limit v_quiz.pool_size
      ) sub;
    else
      select array_agg(sub.id) into v_q_ids
      from (
        select qq.id
        from public.quiz_questions qq
        where qq.quiz_id = p_quiz_id
        order by random()
      ) sub;
    end if;
  else
    select array_agg(sub.id) into v_q_ids
    from (
      select qq.id
      from public.quiz_questions qq
      where qq.quiz_id = p_quiz_id
      order by qq.position asc, qq.id asc
    ) sub;
  end if;

  if v_q_ids is null or array_length(v_q_ids, 1) is null then
    raise exception 'This quiz does not have any questions yet';
  end if;

  -- Freeze option order (and matching right-column order)
  foreach v_qid in array v_q_ids loop
    select question_type into v_qtype from public.quiz_questions where id = v_qid;

    if v_qtype in ('single_choice', 'multi_select', 'true_false') then
      if coalesce(v_quiz.shuffle_options, true) and v_qtype <> 'true_false' then
        select coalesce(jsonb_agg(sub.id::text), '[]'::jsonb) into v_opts
        from (
          select qo.id from public.quiz_options qo where qo.question_id = v_qid order by random()
        ) sub;
      else
        select coalesce(jsonb_agg(sub.id::text), '[]'::jsonb) into v_opts
        from (
          select qo.id from public.quiz_options qo where qo.question_id = v_qid order by qo.id asc
        ) sub;
      end if;
      v_opt_order := jsonb_set(v_opt_order, array[v_qid::text], v_opts, true);
    elsif v_qtype = 'matching' then
      select coalesce(jsonb_agg(sub.r), '[]'::jsonb) into v_right_items
      from (
        select p->>'right' as r
        from public.quiz_questions qq,
          jsonb_array_elements(coalesce(qq.answer_key->'pairs', '[]'::jsonb)) as p
        where qq.id = v_qid
        order by random()
      ) sub;
      v_opt_order := jsonb_set(v_opt_order, array[v_qid::text], v_right_items, true);
    end if;
  end loop;

  -- Compute server-authoritative expiry timestamp
  if v_quiz.duration_min is not null then
    v_expires := now() + make_interval(mins => v_quiz.duration_min + v_extra_min);
    if v_effective_due is not null and v_effective_due < v_expires then
      v_expires := v_effective_due;
    end if;
  elsif v_effective_due is not null then
    v_expires := v_effective_due;
  end if;

  insert into public.quiz_attempts (
    quiz_id,
    student_id,
    expires_at,
    question_order,
    option_order,
    grading_status,
    extra_minutes_applied
  )
  values (
    p_quiz_id,
    v_uid,
    v_expires,
    to_jsonb(v_q_ids),
    v_opt_order,
    'in_progress',
    v_extra_min
  )
  returning * into v_created;

  return v_created;
end;
$$;

revoke execute on function public.start_quiz_attempt(uuid) from public, anon;
grant execute on function public.start_quiz_attempt(uuid) to authenticated;

-- ---------- 8. SAFE ATTEMPT PAYLOAD RPC (NO ANSWER KEYS WHILE IN PROGRESS!) ----------

create or replace function public.get_student_attempt_payload(p_attempt_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.quiz_attempts;
  v_quiz public.quizzes;
  v_reveal_key boolean := false;
  v_order jsonb;
  v_qid_text text;
  v_qid uuid;
  v_q public.quiz_questions;
  v_ans public.quiz_answers;
  v_questions jsonb := '[]'::jsonb;
  v_opts jsonb;
  v_opt_ids jsonb;
  v_left_items jsonb;
  v_right_items jsonb;
  v_q_obj jsonb;
  v_saved_answers jsonb := '[]'::jsonb;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  select * into v_attempt from public.quiz_attempts where id = p_attempt_id;
  if not found or v_attempt.student_id <> v_uid then
    raise exception 'Quiz attempt not found';
  end if;

  select * into v_quiz from public.quizzes where id = v_attempt.quiz_id;

  -- Determine whether correctness/explanation may be shown (NEVER while in progress!)
  if v_attempt.finished_at is not null then
    if v_quiz.show_results_mode = 'immediately' then
      v_reveal_key := true;
    elsif v_quiz.show_results_mode = 'after_due' and v_quiz.due_at is not null and now() > v_quiz.due_at then
      v_reveal_key := true;
    elsif v_quiz.show_results_mode = 'manual' and v_quiz.results_released_at is not null then
      v_reveal_key := true;
    end if;
  end if;

  v_order := coalesce(v_attempt.question_order, '[]'::jsonb);
  if jsonb_typeof(v_order) <> 'array' or jsonb_array_length(v_order) = 0 then
    select coalesce(jsonb_agg(qq.id::text order by qq.position asc, qq.id asc), '[]'::jsonb)
    into v_order
    from public.quiz_questions qq
    where qq.quiz_id = v_attempt.quiz_id;
  end if;

  for v_qid_text in select jsonb_array_elements_text(v_order) loop
    if v_qid_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      continue;
    end if;
    v_qid := v_qid_text::uuid;
    select * into v_q from public.quiz_questions where id = v_qid and quiz_id = v_attempt.quiz_id;
    if not found then
      continue;
    end if;

    v_opt_ids := coalesce(v_attempt.option_order->v_qid_text, '[]'::jsonb);
    v_opts := '[]'::jsonb;
    v_left_items := '[]'::jsonb;
    v_right_items := '[]'::jsonb;

    if v_q.question_type in ('single_choice', 'multi_select', 'true_false') then
      select coalesce(jsonb_agg(
        case
          when v_reveal_key then jsonb_build_object('id', qo.id, 'question_id', qo.question_id, 'label', qo.label, 'is_correct', qo.is_correct)
          else jsonb_build_object('id', qo.id, 'question_id', qo.question_id, 'label', qo.label)
        end
        order by coalesce(nullif(array_position(
          array(select jsonb_array_elements_text(v_opt_ids)),
          qo.id::text
        ), 0), 9999), qo.id asc
      ), '[]'::jsonb)
      into v_opts
      from public.quiz_options qo
      where qo.question_id = v_q.id;
    elsif v_q.question_type = 'matching' then
      select coalesce(jsonb_agg(p->>'left'), '[]'::jsonb) into v_left_items
      from jsonb_array_elements(coalesce(v_q.answer_key->'pairs', '[]'::jsonb)) as p;

      if jsonb_typeof(v_opt_ids) = 'array' and jsonb_array_length(v_opt_ids) > 0 then
        v_right_items := v_opt_ids;
      else
        select coalesce(jsonb_agg(p->>'right' order by p->>'right'), '[]'::jsonb) into v_right_items
        from jsonb_array_elements(coalesce(v_q.answer_key->'pairs', '[]'::jsonb)) as p;
      end if;
    end if;

    select * into v_ans from public.quiz_answers where attempt_id = p_attempt_id and question_id = v_q.id;

    v_q_obj := jsonb_build_object(
      'id', v_q.id,
      'quiz_id', v_q.quiz_id,
      'prompt', v_q.prompt,
      'position', v_q.position,
      'question_type', v_q.question_type,
      'points', v_q.points,
      'topic', v_q.topic,
      'difficulty', v_q.difficulty,
      'options', v_opts,
      'matching_left', v_left_items,
      'matching_right', v_right_items,
      'max_words', v_q.answer_key->'max_words',
      'unit', v_q.answer_key->'unit'
    );

    if v_reveal_key then
      v_q_obj := v_q_obj || jsonb_build_object(
        'explanation', v_q.explanation,
        'answer_result', case when v_ans.question_id is not null then jsonb_build_object(
          'is_correct', v_ans.is_correct,
          'earned_points', v_ans.earned_points,
          'max_points', v_ans.max_points,
          'feedback', v_ans.feedback,
          'needs_manual_grade', v_ans.needs_manual_grade
        ) else null end
      );
    end if;

    v_questions := v_questions || jsonb_build_array(v_q_obj);

    if v_ans.question_id is not null then
      v_saved_answers := v_saved_answers || jsonb_build_array(
        jsonb_build_object(
          'question_id', v_ans.question_id,
          'option_id', v_ans.option_id,
          'response_json', v_ans.response_json
        )
      );
    end if;
  end loop;

  return jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', v_attempt.id,
      'quiz_id', v_attempt.quiz_id,
      'student_id', v_attempt.student_id,
      'score', case when v_attempt.finished_at is not null and (v_reveal_key or v_quiz.show_results_mode <> 'manual') then v_attempt.score else null end,
      'passed', case when v_attempt.finished_at is not null and (v_reveal_key or v_quiz.show_results_mode <> 'manual') then v_attempt.passed else null end,
      'earned_points', case when v_attempt.finished_at is not null and (v_reveal_key or v_quiz.show_results_mode <> 'manual') then v_attempt.earned_points else null end,
      'total_points', v_attempt.total_points,
      'started_at', v_attempt.started_at,
      'finished_at', v_attempt.finished_at,
      'expires_at', v_attempt.expires_at,
      'grading_status', v_attempt.grading_status,
      'integrity_count', v_attempt.integrity_count,
      'extra_minutes_applied', v_attempt.extra_minutes_applied,
      'question_order', v_order,
      'option_order', v_attempt.option_order
    ),
    'reveal_key', v_reveal_key,
    'questions', v_questions,
    'saved_answers', v_saved_answers,
    'server_now', now()
  );
end;
$$;

revoke execute on function public.get_student_attempt_payload(uuid) from public, anon;
grant execute on function public.get_student_attempt_payload(uuid) to authenticated;

-- ---------- 9. AUTOSAVE ANSWER RPC (SERVER-CHECKED TIMER) ----------

create or replace function public.save_quiz_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_option_id uuid default null,
  p_response_json jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.quiz_attempts;
  v_valid_oid uuid := p_option_id;
  v_resp jsonb := coalesce(p_response_json, '{}'::jsonb);
  v_points numeric;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  select * into v_attempt
  from public.quiz_attempts
  where id = p_attempt_id
  for update;

  if not found or v_attempt.student_id <> v_uid then
    raise exception 'Quiz attempt not found';
  end if;

  if v_attempt.finished_at is not null then
    raise exception 'This attempt has already been submitted';
  end if;

  if v_attempt.expires_at is not null and now() > (v_attempt.expires_at + interval '15 seconds') then
    raise exception 'Time has expired for this attempt';
  end if;

  select coalesce(qq.points, 1) into v_points
  from public.quiz_questions qq
  where qq.id = p_question_id and qq.quiz_id = v_attempt.quiz_id;

  if not found then
    raise exception 'Question does not belong to this quiz';
  end if;

  -- Restrict saving to questions inside this attempt's pool if one is frozen
  if jsonb_typeof(coalesce(v_attempt.question_order, '[]'::jsonb)) = 'array'
     and jsonb_array_length(v_attempt.question_order) > 0
     and not (v_attempt.question_order ? p_question_id::text) then
    raise exception 'Question is not part of this attempt';
  end if;

  if v_valid_oid is not null and not exists (
    select 1 from public.quiz_options qo
    where qo.id = v_valid_oid and qo.question_id = p_question_id
  ) then
    v_valid_oid := null;
  end if;

  if v_valid_oid is not null and not (v_resp ? 'option_id') then
    v_resp := v_resp || jsonb_build_object('option_id', v_valid_oid);
  end if;

  insert into public.quiz_answers (
    attempt_id,
    question_id,
    option_id,
    response_json,
    max_points,
    updated_at
  )
  values (
    p_attempt_id,
    p_question_id,
    v_valid_oid,
    v_resp,
    v_points,
    now()
  )
  on conflict (attempt_id, question_id)
  do update set
    option_id = excluded.option_id,
    response_json = excluded.response_json,
    max_points = excluded.max_points,
    updated_at = now();

  return jsonb_build_object('saved', true, 'saved_at', now());
end;
$$;

revoke execute on function public.save_quiz_answer(uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_quiz_answer(uuid, uuid, uuid, jsonb) to authenticated;

-- ---------- 10. SUBMIT & GRADE ATTEMPT RPC (ALL 7 QUESTION TYPES) ----------

create or replace function public.submit_quiz_attempt(
  p_attempt_id uuid,
  p_answers jsonb default '[]'::jsonb
)
returns public.quiz_attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.quiz_attempts;
  v_quiz public.quizzes;
  v_item jsonb;
  v_qid uuid;
  v_oid uuid;
  v_resp jsonb;
  v_q public.quiz_questions;
  v_grade record;
  v_reason text := 'manual_submit';
  v_order jsonb;
  v_qid_text text;
  v_ans public.quiz_answers;
  v_is_late boolean := false;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  select * into v_attempt
  from public.quiz_attempts
  where id = p_attempt_id
  for update;

  if not found or v_attempt.student_id <> v_uid then
    raise exception 'Quiz attempt not found';
  end if;

  if v_attempt.finished_at is not null then
    raise exception 'This quiz attempt has already been submitted';
  end if;

  select * into v_quiz from public.quizzes where id = v_attempt.quiz_id;

  if v_attempt.expires_at is not null and now() > (v_attempt.expires_at + interval '60 seconds') then
    v_is_late := true;
    v_reason := 'expired_auto';
  elsif v_attempt.expires_at is not null and now() > v_attempt.expires_at then
    v_reason := 'expired_auto';
  end if;

  -- Upsert provided final answers ONLY when within expiry grace window
  if not v_is_late then
    for v_item in select * from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) loop
      if nullif(v_item->>'question_id', '') is null then
        continue;
      end if;
      v_qid := (v_item->>'question_id')::uuid;
      v_oid := nullif(v_item->>'option_id', '')::uuid;
      v_resp := coalesce(v_item->'response_json', '{}'::jsonb);

      if not exists (
        select 1 from public.quiz_questions qq
        where qq.id = v_qid and qq.quiz_id = v_attempt.quiz_id
      ) then
        continue;
      end if;

      if jsonb_typeof(coalesce(v_attempt.question_order, '[]'::jsonb)) = 'array'
         and jsonb_array_length(v_attempt.question_order) > 0
         and not (v_attempt.question_order ? v_qid::text) then
        continue;
      end if;

      if v_oid is not null and not exists (
        select 1 from public.quiz_options qo
        where qo.id = v_oid and qo.question_id = v_qid
      ) then
        v_oid := null;
      end if;

      if v_oid is not null and not (v_resp ? 'option_id') then
        v_resp := v_resp || jsonb_build_object('option_id', v_oid);
      end if;

      insert into public.quiz_answers (attempt_id, question_id, option_id, response_json, updated_at)
      values (p_attempt_id, v_qid, v_oid, v_resp, now())
      on conflict (attempt_id, question_id)
      do update set
        option_id = excluded.option_id,
        response_json = excluded.response_json,
        updated_at = now();
    end loop;
  end if;

  -- Ensure every question in the attempt's pool has an answer row, then grade each
  v_order := coalesce(v_attempt.question_order, '[]'::jsonb);
  if jsonb_typeof(v_order) <> 'array' or jsonb_array_length(v_order) = 0 then
    select coalesce(jsonb_agg(qq.id::text), '[]'::jsonb)
    into v_order
    from public.quiz_questions qq
    where qq.quiz_id = v_attempt.quiz_id;
  end if;

  for v_qid_text in select jsonb_array_elements_text(v_order) loop
    if v_qid_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      continue;
    end if;
    v_qid := v_qid_text::uuid;
    select * into v_q from public.quiz_questions where id = v_qid and quiz_id = v_attempt.quiz_id;
    if not found then
      continue;
    end if;

    insert into public.quiz_answers (attempt_id, question_id, max_points, response_json)
    values (p_attempt_id, v_qid, coalesce(v_q.points, 1), '{}'::jsonb)
    on conflict (attempt_id, question_id) do nothing;

    select * into v_ans from public.quiz_answers where attempt_id = p_attempt_id and question_id = v_qid;

    select * into v_grade from public._grade_single_quiz_answer(v_q, v_ans.option_id, v_ans.response_json);

    update public.quiz_answers
    set
      is_correct = v_grade.is_correct,
      earned_points = v_grade.earned_points,
      max_points = coalesce(v_q.points, 1),
      needs_manual_grade = coalesce(v_grade.needs_manual_grade, false),
      updated_at = now()
    where attempt_id = p_attempt_id and question_id = v_qid;
  end loop;

  v_attempt := public._recompute_attempt_score(p_attempt_id, true, v_reason);

  insert into public.notifications (user_id, type, message, link)
  values (
    v_uid,
    case when v_attempt.grading_status = 'needs_grading' then 'quiz_submitted' else 'quiz_graded' end,
    case
      when v_attempt.grading_status = 'needs_grading' then
        'Quiz submitted: ' || v_quiz.title || ' — awaiting manual review'
      else
        'Quiz completed: ' || v_quiz.title || ' — ' || coalesce(v_attempt.score, 0)::text || '% (' || case when v_attempt.passed then 'Passed' else 'Did not pass' end || ')'
    end,
    '/student/courses/' || v_quiz.course_id::text || '/quizzes/' || v_quiz.id::text
  );

  return v_attempt;
end;
$$;

revoke execute on function public.submit_quiz_attempt(uuid, jsonb) from public, anon;
grant execute on function public.submit_quiz_attempt(uuid, jsonb) to authenticated;

-- ---------- 11. INTEGRITY EVENT LOGGING RPC ----------

create or replace function public.log_quiz_integrity_event(
  p_attempt_id uuid,
  p_event_type text,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.quiz_attempts;
  v_new_count int;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  if p_event_type not in ('tab_hidden', 'window_blur', 'copy', 'paste', 'fullscreen_exit') then
    raise exception 'Invalid integrity event type';
  end if;

  select * into v_attempt from public.quiz_attempts where id = p_attempt_id for update;
  if not found or v_attempt.student_id <> v_uid then
    raise exception 'Quiz attempt not found';
  end if;

  if v_attempt.finished_at is not null then
    return jsonb_build_object('logged', false, 'integrity_count', v_attempt.integrity_count);
  end if;

  insert into public.quiz_integrity_events (attempt_id, event_type, metadata)
  values (p_attempt_id, p_event_type, coalesce(p_metadata, '{}'::jsonb));

  update public.quiz_attempts
  set integrity_count = integrity_count + 1
  where id = p_attempt_id
  returning integrity_count into v_new_count;

  return jsonb_build_object('logged', true, 'integrity_count', v_new_count);
end;
$$;

revoke execute on function public.log_quiz_integrity_event(uuid, text, jsonb) from public, anon;
grant execute on function public.log_quiz_integrity_event(uuid, text, jsonb) to authenticated;

-- ---------- 12. MANUAL GRADE & REGRADE RPCs ----------

create or replace function public.grade_quiz_attempt_answers(
  p_attempt_id uuid,
  p_grades jsonb
)
returns public.quiz_attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.quiz_attempts;
  v_quiz public.quizzes;
  v_item jsonb;
  v_qid uuid;
  v_pts numeric;
  v_max numeric;
  v_fb text;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  select * into v_attempt from public.quiz_attempts where id = p_attempt_id for update;
  if not found then
    raise exception 'Quiz attempt not found';
  end if;

  select * into v_quiz from public.quizzes where id = v_attempt.quiz_id;
  if not public.owns_course(v_quiz.course_id) then
    raise exception 'Forbidden';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_grades, '[]'::jsonb)) loop
    if nullif(v_item->>'question_id', '') is null then
      continue;
    end if;
    v_qid := (v_item->>'question_id')::uuid;
    select coalesce(points, 1) into v_max from public.quiz_questions where id = v_qid and quiz_id = v_quiz.id;
    if not found then
      continue;
    end if;

    v_pts := least(v_max, greatest(0::numeric, coalesce((v_item->>'earned_points')::numeric, 0)));
    v_fb := nullif(trim(coalesce(v_item->>'feedback', '')), '');

    insert into public.quiz_answers (attempt_id, question_id, max_points, earned_points, is_correct, feedback, needs_manual_grade, graded_by, graded_at, updated_at)
    values (p_attempt_id, v_qid, v_max, v_pts, (v_pts >= v_max and v_max > 0), v_fb, false, v_uid, now(), now())
    on conflict (attempt_id, question_id)
    do update set
      max_points = v_max,
      earned_points = excluded.earned_points,
      is_correct = excluded.is_correct,
      feedback = excluded.feedback,
      needs_manual_grade = false,
      graded_by = v_uid,
      graded_at = now(),
      updated_at = now();
  end loop;

  v_attempt := public._recompute_attempt_score(p_attempt_id, false, null);

  insert into public.notifications (user_id, type, message, link)
  values (
    v_attempt.student_id,
    'quiz_graded',
    'Your quiz was graded: ' || v_quiz.title || ' — ' || coalesce(v_attempt.score, 0)::text || '%',
    '/student/courses/' || v_quiz.course_id::text || '/quizzes/' || v_quiz.id::text
  );

  return v_attempt;
end;
$$;

revoke execute on function public.grade_quiz_attempt_answers(uuid, jsonb) from public, anon;
grant execute on function public.grade_quiz_attempt_answers(uuid, jsonb) to authenticated;

create or replace function public.regrade_quiz_attempts(p_quiz_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_quiz public.quizzes;
  v_att record;
  v_ans record;
  v_q public.quiz_questions;
  v_grade record;
  v_count int := 0;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if not found then
    raise exception 'Quiz not found';
  end if;

  if not public.owns_course(v_quiz.course_id) then
    raise exception 'Forbidden';
  end if;

  for v_att in
    select id from public.quiz_attempts
    where quiz_id = p_quiz_id and finished_at is not null
  loop
    for v_ans in
      select qa.* from public.quiz_answers qa
      where qa.attempt_id = v_att.id
        and qa.graded_by is null -- Preserve manual overrides
    loop
      select * into v_q from public.quiz_questions where id = v_ans.question_id and quiz_id = p_quiz_id;
      if not found then
        continue;
      end if;

      select * into v_grade from public._grade_single_quiz_answer(v_q, v_ans.option_id, v_ans.response_json);

      update public.quiz_answers
      set
        is_correct = v_grade.is_correct,
        earned_points = v_grade.earned_points,
        max_points = coalesce(v_q.points, 1),
        needs_manual_grade = coalesce(v_grade.needs_manual_grade, false),
        updated_at = now()
      where attempt_id = v_att.id and question_id = v_ans.question_id;
    end loop;

    perform public._recompute_attempt_score(v_att.id, false, null);
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('regraded_attempts', v_count);
end;
$$;

revoke execute on function public.regrade_quiz_attempts(uuid) from public, anon;
grant execute on function public.regrade_quiz_attempts(uuid) to authenticated;

-- ---------- 13. REALTIME PUBLICATION ----------

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array ['quiz_attempts', 'quiz_integrity_events'] loop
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
