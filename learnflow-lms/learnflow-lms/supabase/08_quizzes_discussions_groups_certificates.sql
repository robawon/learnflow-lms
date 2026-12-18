-- =====================================================================
--  08_quizzes_discussions_groups_certificates.sql
--  RLS policies, helper functions, and atomic RPC workflows for:
--  1. Quizzes, Questions, Options, Attempts & Answers (auto-grading RPC)
--  2. Study Groups & Group Members (auto-join owner trigger)
--  3. Course & Group Discussions (moderation + reporting RPC)
--  4. Course Certificates (eligibility check + verification RPC)
--  Run AFTER 07_announcements_and_notifications.sql.
-- =====================================================================

-- ---------- 1. HELPER FUNCTIONS ----------

-- Returns the course id a quiz belongs to.
create or replace function public.course_of_quiz(qid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select course_id from public.quizzes where id = qid;
$$;

-- Returns the course id a quiz question belongs to.
create or replace function public.course_of_quiz_question(qqid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select q.course_id
  from public.quiz_questions qq
  join public.quizzes q on q.id = qq.quiz_id
  where qq.id = qqid;
$$;

-- Returns the quiz id an attempt belongs to.
create or replace function public.quiz_of_attempt(aid uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select quiz_id from public.quiz_attempts where id = aid;
$$;

-- True when the logged-in user belongs to or owns a study group.
create or replace function public.is_group_member(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.study_group_members
    where group_id = gid and student_id = auth.uid()
  ) or exists (
    select 1 from public.study_groups
    where id = gid and owner_id = auth.uid()
  );
$$;

-- True when two users share an active course (instructor/student) or study group.
create or replace function public.shares_learning_space(target_uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.enrollments e1
    join public.enrollments e2 on e1.course_id = e2.course_id
    where e1.student_id = auth.uid()
      and e2.student_id = target_uid
      and e1.status in ('active', 'completed')
      and e2.status in ('active', 'completed')
  ) or exists (
    select 1
    from public.enrollments e
    join public.courses c on c.id = e.course_id
    where e.student_id = auth.uid()
      and c.instructor_id = target_uid
      and e.status in ('active', 'completed')
  ) or exists (
    select 1
    from public.study_group_members m1
    join public.study_group_members m2 on m1.group_id = m2.group_id
    where m1.student_id = auth.uid()
      and m2.student_id = target_uid
  );
$$;

drop policy if exists "profiles peers read" on public.profiles;
create policy "profiles peers read" on public.profiles
  for select using (
    public.is_active_user() and public.shares_learning_space(id)
  );

-- ---------- 2. QUIZZES RLS & GRADING RPCs ----------

drop policy if exists "quizzes owner" on public.quizzes;
create policy "quizzes owner" on public.quizzes
  for all
  using (public.owns_course(course_id))
  with check (public.owns_course(course_id));

drop policy if exists "quizzes enrolled read" on public.quizzes;
create policy "quizzes enrolled read" on public.quizzes
  for select using (public.is_enrolled(course_id));

drop policy if exists "quiz_questions owner" on public.quiz_questions;
create policy "quiz_questions owner" on public.quiz_questions
  for all
  using (public.owns_course(public.course_of_quiz(quiz_id)))
  with check (public.owns_course(public.course_of_quiz(quiz_id)));

drop policy if exists "quiz_questions enrolled read" on public.quiz_questions;
create policy "quiz_questions enrolled read" on public.quiz_questions
  for select using (public.is_enrolled(public.course_of_quiz(quiz_id)));

drop policy if exists "quiz_options owner" on public.quiz_options;
create policy "quiz_options owner" on public.quiz_options
  for all
  using (public.owns_course(public.course_of_quiz_question(question_id)))
  with check (public.owns_course(public.course_of_quiz_question(question_id)));

drop policy if exists "quiz_options enrolled read" on public.quiz_options;
create policy "quiz_options enrolled read" on public.quiz_options
  for select using (public.is_enrolled(public.course_of_quiz_question(question_id)));

drop policy if exists "quiz_attempts student read" on public.quiz_attempts;
create policy "quiz_attempts student read" on public.quiz_attempts
  for select using (student_id = auth.uid());

drop policy if exists "quiz_attempts owner read" on public.quiz_attempts;
create policy "quiz_attempts owner read" on public.quiz_attempts
  for select using (public.owns_course(public.course_of_quiz(quiz_id)));

drop policy if exists "quiz_attempts student insert" on public.quiz_attempts;
create policy "quiz_attempts student insert" on public.quiz_attempts
  for insert with check (
    student_id = auth.uid()
    and public.is_enrolled(public.course_of_quiz(quiz_id))
    and score is null
    and passed is null
    and finished_at is null
  );

drop policy if exists "quiz_answers student read" on public.quiz_answers;
create policy "quiz_answers student read" on public.quiz_answers
  for select using (
    exists (
      select 1 from public.quiz_attempts a
      where a.id = attempt_id and a.student_id = auth.uid()
    )
  );

drop policy if exists "quiz_answers owner read" on public.quiz_answers;
create policy "quiz_answers owner read" on public.quiz_answers
  for select using (
    public.owns_course(public.course_of_quiz(public.quiz_of_attempt(attempt_id)))
  );

drop policy if exists "quiz_answers student write" on public.quiz_answers;
create policy "quiz_answers student write" on public.quiz_answers
  for all
  using (
    exists (
      select 1 from public.quiz_attempts a
      where a.id = attempt_id and a.student_id = auth.uid() and a.finished_at is null
    )
  )
  with check (
    exists (
      select 1 from public.quiz_attempts a
      where a.id = attempt_id and a.student_id = auth.uid() and a.finished_at is null
    )
  );

-- Starts (or resumes) a quiz attempt for an enrolled active student while enforcing window and max_attempts.
create or replace function public.start_quiz_attempt(p_quiz_id uuid)
returns public.quiz_attempts
language plpgsql
security definer
set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_quiz public.quizzes;
  v_existing public.quiz_attempts;
  v_attempts_count int;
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

  if v_quiz.opens_at is not null and now() < v_quiz.opens_at then
    raise exception 'This quiz has not opened yet';
  end if;

  if v_quiz.due_at is not null and now() > v_quiz.due_at then
    raise exception 'This quiz due date has passed';
  end if;

  -- Resume an in-progress attempt if one exists
  select * into v_existing
  from public.quiz_attempts
  where quiz_id = p_quiz_id and student_id = v_uid and finished_at is null
  order by started_at desc
  limit 1;

  if found then
    return v_existing;
  end if;

  select count(*) into v_attempts_count
  from public.quiz_attempts
  where quiz_id = p_quiz_id and student_id = v_uid;

  if v_attempts_count >= coalesce(v_quiz.max_attempts, 1) then
    raise exception 'Maximum attempts reached for this quiz';
  end if;

  insert into public.quiz_attempts (quiz_id, student_id)
  values (p_quiz_id, v_uid)
  returning * into v_created;

  return v_created;
end $$;

revoke execute on function public.start_quiz_attempt(uuid) from public, anon;
grant execute on function public.start_quiz_attempt(uuid) to authenticated;

-- Atomically records student answers and grades the quiz attempt server-side.
create or replace function public.submit_quiz_attempt(
  p_attempt_id uuid,
  p_answers jsonb default '[]'::jsonb
)
returns public.quiz_attempts
language plpgsql
security definer
set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.quiz_attempts;
  v_quiz public.quizzes;
  v_total int;
  v_correct int;
  v_score numeric;
  v_passed boolean;
  v_item jsonb;
  v_qid uuid;
  v_oid uuid;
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

  -- Upsert student answers scoped strictly to questions in this quiz
  for v_item in select * from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) loop
    v_qid := nullif(v_item->>'question_id', '')::uuid;
    v_oid := nullif(v_item->>'option_id', '')::uuid;

    if v_qid is not null and exists (
      select 1 from public.quiz_questions qq
      where qq.id = v_qid and qq.quiz_id = v_attempt.quiz_id
    ) then
      if v_oid is not null and not exists (
        select 1 from public.quiz_options qo
        where qo.id = v_oid and qo.question_id = v_qid
      ) then
        v_oid := null;
      end if;

      insert into public.quiz_answers (attempt_id, question_id, option_id)
      values (p_attempt_id, v_qid, v_oid)
      on conflict (attempt_id, question_id)
      do update set option_id = excluded.option_id;
    end if;
  end loop;

  select count(*) into v_total
  from public.quiz_questions
  where quiz_id = v_attempt.quiz_id;

  select count(*) into v_correct
  from public.quiz_answers qa
  join public.quiz_options qo on qo.id = qa.option_id
  where qa.attempt_id = p_attempt_id
    and qo.is_correct = true;

  v_score := case
    when v_total > 0 then round((v_correct::numeric / v_total::numeric) * 100, 1)
    else 100
  end;
  v_passed := v_score >= coalesce(v_quiz.pass_score, 50);

  update public.quiz_attempts
  set
    score = v_score,
    passed = v_passed,
    finished_at = now()
  where id = p_attempt_id
  returning * into v_attempt;

  insert into public.notifications (user_id, type, message, link)
  values (
    v_uid,
    'quiz_graded',
    'Quiz completed: ' || v_quiz.title || ' — ' || v_score::text || '% (' || case when v_passed then 'Passed' else 'Try again' end || ')',
    '/student/courses/' || v_quiz.course_id::text || '/quizzes/' || v_quiz.id::text
  );

  return v_attempt;
end $$;

revoke execute on function public.submit_quiz_attempt(uuid, jsonb) from public, anon;
grant execute on function public.submit_quiz_attempt(uuid, jsonb) to authenticated;

-- ---------- 3. STUDY GROUPS & MEMBERS ----------

create index if not exists idx_study_groups_course_created
  on public.study_groups (course_id, created_at desc);

drop policy if exists "study_groups read" on public.study_groups;
create policy "study_groups read" on public.study_groups
  for select using (
    public.is_active_user() and (
      course_id is null
      or public.is_enrolled(course_id)
      or public.owns_course(course_id)
      or public.is_group_member(id)
      or public.current_role_is('admin')
    )
  );

drop policy if exists "study_groups insert" on public.study_groups;
create policy "study_groups insert" on public.study_groups
  for insert with check (
    public.is_active_user()
    and owner_id = auth.uid()
    and (course_id is null or public.is_enrolled(course_id) or public.owns_course(course_id))
  );

drop policy if exists "study_groups update" on public.study_groups;
create policy "study_groups update" on public.study_groups
  for update
  using (owner_id = auth.uid() or public.current_role_is('admin'))
  with check (owner_id = auth.uid() or public.current_role_is('admin'));

drop policy if exists "study_groups delete" on public.study_groups;
create policy "study_groups delete" on public.study_groups
  for delete using (owner_id = auth.uid() or public.current_role_is('admin'));

-- Automatically add creator as the first group member
create or replace function public.add_group_owner_as_member()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.study_group_members (group_id, student_id)
  values (new.id, new.owner_id)
  on conflict (group_id, student_id) do nothing;
  return new;
end $$;

drop trigger if exists on_study_group_created on public.study_groups;
create trigger on_study_group_created
  after insert on public.study_groups
  for each row execute function public.add_group_owner_as_member();

drop policy if exists "study_group_members read" on public.study_group_members;
create policy "study_group_members read" on public.study_group_members
  for select using (
    public.is_active_user() and exists (
      select 1 from public.study_groups g
      where g.id = group_id
        and (
          g.course_id is null
          or public.is_enrolled(g.course_id)
          or public.owns_course(g.course_id)
          or public.is_group_member(g.id)
          or public.current_role_is('admin')
        )
    )
  );

drop policy if exists "study_group_members join" on public.study_group_members;
create policy "study_group_members join" on public.study_group_members
  for insert with check (
    public.is_active_user()
    and student_id = auth.uid()
    and exists (
      select 1 from public.study_groups g
      where g.id = group_id
        and (g.course_id is null or public.is_enrolled(g.course_id) or public.owns_course(g.course_id))
    )
  );

drop policy if exists "study_group_members leave" on public.study_group_members;
create policy "study_group_members leave" on public.study_group_members
  for delete using (
    student_id = auth.uid()
    or exists (select 1 from public.study_groups g where g.id = group_id and g.owner_id = auth.uid())
    or public.current_role_is('admin')
  );

-- ---------- 4. DISCUSSION POSTS & REPORTING ----------

create index if not exists idx_discussion_posts_course_created
  on public.discussion_posts (course_id, created_at asc);
create index if not exists idx_discussion_posts_group_created
  on public.discussion_posts (group_id, created_at asc);

drop policy if exists "discussion_posts read" on public.discussion_posts;
create policy "discussion_posts read" on public.discussion_posts
  for select using (
    (course_id is not null and (public.is_enrolled(course_id) or public.owns_course(course_id)))
    or (group_id is not null and public.is_group_member(group_id))
    or public.current_role_is('admin')
  );

drop policy if exists "discussion_posts insert" on public.discussion_posts;
create policy "discussion_posts insert" on public.discussion_posts
  for insert with check (
    public.is_active_user()
    and author_id = auth.uid()
    and reported = false
    and (
      (course_id is not null and (public.is_enrolled(course_id) or public.owns_course(course_id)))
      or (group_id is not null and public.is_group_member(group_id))
    )
  );

drop policy if exists "discussion_posts update" on public.discussion_posts;
create policy "discussion_posts update" on public.discussion_posts
  for update
  using (
    author_id = auth.uid()
    or (course_id is not null and public.owns_course(course_id))
    or public.current_role_is('admin')
  )
  with check (
    author_id = auth.uid()
    or (course_id is not null and public.owns_course(course_id))
    or public.current_role_is('admin')
  );

drop policy if exists "discussion_posts delete" on public.discussion_posts;
create policy "discussion_posts delete" on public.discussion_posts
  for delete using (
    author_id = auth.uid()
    or (course_id is not null and public.owns_course(course_id))
    or (group_id is not null and exists (
      select 1 from public.study_groups g where g.id = group_id and g.owner_id = auth.uid()
    ))
    or public.current_role_is('admin')
  );

-- Allows any active participant who can read a post to report it for moderation.
create or replace function public.report_discussion_post(p_post_id uuid)
returns public.discussion_posts
language plpgsql
security definer
set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_post public.discussion_posts;
  v_instructor uuid;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  select * into v_post from public.discussion_posts where id = p_post_id;
  if not found then
    raise exception 'Discussion post not found';
  end if;

  if not (
    (v_post.course_id is not null and (public.is_enrolled(v_post.course_id) or public.owns_course(v_post.course_id)))
    or (v_post.group_id is not null and public.is_group_member(v_post.group_id))
    or public.current_role_is('admin')
  ) then
    raise exception 'Forbidden';
  end if;

  update public.discussion_posts
  set reported = true
  where id = p_post_id
  returning * into v_post;

  if v_post.course_id is not null then
    select instructor_id into v_instructor from public.courses where id = v_post.course_id;
    if v_instructor is not null then
      insert into public.notifications (user_id, type, message, link)
      values (
        v_instructor,
        'post_reported',
        'A discussion post was flagged for review.',
        '/instructor/courses/' || v_post.course_id::text || '/discussions'
      );
    end if;
  end if;

  return v_post;
end $$;

revoke execute on function public.report_discussion_post(uuid) from public, anon;
grant execute on function public.report_discussion_post(uuid) to authenticated;

-- ---------- 5. CERTIFICATES & VERIFICATION ----------

drop policy if exists "certificates read" on public.certificates;
create policy "certificates read" on public.certificates
  for select using (
    student_id = auth.uid() or public.owns_course(course_id)
  );

-- Checks completion requirements and issues a verified certificate to the enrolled student.
create or replace function public.issue_course_certificate(p_course_id uuid)
returns public.certificates
language plpgsql
security definer
set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.certificates;
  v_course public.courses;
  v_missing_lessons int;
  v_failed_quizzes int;
  v_code text;
  v_created public.certificates;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'Active account required';
  end if;

  if not public.is_enrolled(p_course_id) then
    raise exception 'You must be enrolled in this course to earn a certificate';
  end if;

  select * into v_existing
  from public.certificates
  where student_id = v_uid and course_id = p_course_id;
  if found then
    return v_existing;
  end if;

  select * into v_course from public.courses where id = p_course_id;

  select count(*) into v_missing_lessons
  from public.lessons l
  join public.course_modules m on m.id = l.module_id
  where m.course_id = p_course_id
    and coalesce(l.required, true) = true
    and not exists (
      select 1 from public.lesson_progress lp
      where lp.lesson_id = l.id and lp.student_id = v_uid
    );

  if v_missing_lessons > 0 then
    raise exception 'Complete all required lessons (% remaining) before claiming your certificate', v_missing_lessons;
  end if;

  select count(*) into v_failed_quizzes
  from public.quizzes q
  where q.course_id = p_course_id
    and not exists (
      select 1 from public.quiz_attempts qa
      where qa.quiz_id = q.id
        and qa.student_id = v_uid
        and qa.passed = true
    );

  if v_failed_quizzes > 0 then
    raise exception 'Pass all course quizzes (% remaining) before claiming your certificate', v_failed_quizzes;
  end if;

  v_code := 'LF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  insert into public.certificates (student_id, course_id, code)
  values (v_uid, p_course_id, v_code)
  returning * into v_created;

  update public.enrollments
  set status = 'completed'
  where student_id = v_uid and course_id = p_course_id;

  insert into public.notifications (user_id, type, message, link)
  values (
    v_uid,
    'certificate_issued',
    'Certificate earned for ' || coalesce(v_course.title, 'Course') || ' (' || v_code || ')',
    '/student/certificates/' || v_created.id::text
  );

  return v_created;
end $$;

revoke execute on function public.issue_course_certificate(uuid) from public, anon;
grant execute on function public.issue_course_certificate(uuid) to authenticated;

-- Public certificate verification by verification code (returns only non-sensitive credential metadata).
create or replace function public.verify_certificate(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public as $$
declare
  v_row record;
begin
  select
    cert.id,
    cert.code,
    cert.issued_at,
    stu.full_name as student_name,
    c.id as course_id,
    c.title as course_title,
    inst.full_name as instructor_name
  into v_row
  from public.certificates cert
  join public.profiles stu on stu.id = cert.student_id
  join public.courses c on c.id = cert.course_id
  join public.profiles inst on inst.id = c.instructor_id
  where upper(cert.code) = upper(trim(p_code));

  if not found then
    return jsonb_build_object('valid', false);
  end if;

  return jsonb_build_object(
    'valid', true,
    'id', v_row.id,
    'code', v_row.code,
    'issued_at', v_row.issued_at,
    'student_name', v_row.student_name,
    'course_id', v_row.course_id,
    'course_title', v_row.course_title,
    'instructor_name', v_row.instructor_name
  );
end $$;

grant execute on function public.verify_certificate(text) to anon, authenticated;

-- ---------- 6. REALTIME PUBLICATION ----------
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array ['discussion_posts', 'study_groups', 'certificates'] loop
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
