-- =====================================================================
--  14_fix_everything_and_seed_cs_courses.sql
--  ONE-SHOT idempotent SQL script for Supabase SQL Editor:
--    1. Fixes courses RLS (using the real public.enroll_type enum!).
--    2. Fixes study_groups, study_group_members & discussion_posts RLS.
--    3. Unlocks full admin users list + profile backfill.
--    4. Enables saved linked accounts & audit logs (supports verified
--       password-based switching including admin accounts).
--    5. Seeds 3 FULL published Computer Science courses (each with
--       3 modules, 9 detailed lessons, and 2 assignments) owned by
--       instructor account: babiwill00@gmail.com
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

create or replace function public.teaches_student(sid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.enrollments e
    join public.courses c on c.id = e.course_id
    where e.student_id = sid and c.instructor_id = auth.uid()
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

-- ---------- 1. ADMIN FULL USERS LIST ----------
insert into public.profiles (id, full_name, email, role, status)
select
  u.id,
  coalesce(nullif(trim(u.raw_user_meta_data->>'full_name'), ''), u.email, 'User'),
  u.email,
  'student'::public.user_role,
  'active'::public.account_status
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

alter table public.profiles enable row level security;

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select
  using (
    id = auth.uid()
    or public.current_role_is('admin')
    or public.teaches_student(id)
    or exists (
      select 1 from public.study_group_members m1
      join public.study_group_members m2 on m1.group_id = m2.group_id
      where m1.student_id = auth.uid() and m2.student_id = profiles.id
    )
  );

create or replace function public.admin_list_users(
  p_search text default null,
  p_role text default null,
  p_status text default null,
  p_limit int default 100,
  p_offset int default 0
)
returns table (
  id uuid,
  full_name text,
  email text,
  role public.user_role,
  status public.account_status,
  requested_role text,
  department text,
  study_year text,
  bio text,
  avatar_url text,
  created_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_search text := nullif(trim(coalesce(p_search, '')), '');
  v_role text := case when p_role in ('student', 'instructor', 'admin') then p_role else null end;
  v_status text := case when p_status in ('active', 'pending', 'rejected', 'suspended') then p_status else null end;
  v_limit int := greatest(1, least(500, coalesce(p_limit, 100)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
begin
  if auth.uid() is null or not public.current_role_is('admin') then
    raise exception 'Forbidden: admin role required';
  end if;

  return query
  with filtered as (
    select
      p.id,
      coalesce(nullif(trim(p.full_name), ''), p.email, 'Unnamed user') as full_name,
      p.email,
      p.role,
      p.status,
      null::text as requested_role,
      null::text as department,
      null::text as study_year,
      null::text as bio,
      p.avatar_url,
      p.created_at
    from public.profiles p
    where (v_role is null or p.role::text = v_role)
      and (v_status is null or p.status::text = v_status)
      and (
        v_search is null
        or coalesce(p.full_name, '') ilike '%' || v_search || '%'
        or coalesce(p.email, '') ilike '%' || v_search || '%'
      )
  )
  select
    f.id, f.full_name, f.email, f.role, f.status,
    f.requested_role, f.department, f.study_year, f.bio,
    f.avatar_url, f.created_at,
    count(*) over () as total_count
  from filtered f
  order by f.created_at desc nulls last, f.full_name asc
  limit v_limit offset v_offset;
end $$;

revoke all on function public.admin_list_users(text, text, text, int, int) from public, anon;
grant execute on function public.admin_list_users(text, text, text, int, int) to authenticated;

-- ---------- 2. COURSES RLS FIX (uses public.enroll_type) ----------
alter table public.courses enable row level security;

drop policy if exists "courses read" on public.courses;
create policy "courses read" on public.courses for select
  using (
    status = 'published'
    or instructor_id = auth.uid()
    or public.current_role_is('admin')
    or public.is_enrolled(id)
  );

drop policy if exists "courses insert" on public.courses;
create policy "courses insert" on public.courses for insert
  with check (
    (instructor_id = auth.uid() and public.current_role_is('instructor'))
    or public.current_role_is('admin')
  );

drop policy if exists "courses update" on public.courses;
create policy "courses update" on public.courses for update
  using (
    (instructor_id = auth.uid() and public.is_active_user())
    or public.current_role_is('admin')
  )
  with check (
    (instructor_id = auth.uid() and public.is_active_user())
    or public.current_role_is('admin')
  );

drop policy if exists "courses delete" on public.courses;
create policy "courses delete" on public.courses for delete
  using (
    (instructor_id = auth.uid() and public.is_active_user())
    or public.current_role_is('admin')
  );

create or replace function public.create_instructor_course(
  p_title text,
  p_description text default null,
  p_category text default null,
  p_kind text default 'theory',
  p_objectives text default null,
  p_prerequisites text default null,
  p_enrollment text default 'open',
  p_min_quiz_score numeric default 50
)
returns public.courses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_course public.courses;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = v_uid
      and status = 'active'
      and role in ('instructor', 'admin')
  ) then
    raise exception 'Forbidden: active instructor or admin account required';
  end if;

  insert into public.courses (
    instructor_id, title, description, category, kind,
    objectives, prerequisites, enrollment, min_quiz_score, status
  )
  values (
    v_uid,
    trim(p_title),
    nullif(trim(coalesce(p_description, '')), ''),
    nullif(trim(coalesce(p_category, '')), ''),
    coalesce(nullif(trim(p_kind), ''), 'theory')::public.course_kind,
    nullif(trim(coalesce(p_objectives, '')), ''),
    nullif(trim(coalesce(p_prerequisites, '')), ''),
    coalesce(nullif(trim(p_enrollment), ''), 'open')::public.enroll_type,
    greatest(0, least(100, coalesce(p_min_quiz_score, 50))),
    'draft'::public.course_status
  )
  returning * into v_course;

  return v_course;
end $$;

revoke all on function public.create_instructor_course(text, text, text, text, text, text, text, numeric) from public, anon;
grant execute on function public.create_instructor_course(text, text, text, text, text, text, text, numeric) to authenticated;

-- ---------- 3. STUDY GROUPS & DISCUSSIONS RLS FIX ----------
alter table public.study_groups enable row level security;
alter table public.study_group_members enable row level security;
alter table public.discussion_posts enable row level security;

drop policy if exists "study_groups read" on public.study_groups;
create policy "study_groups read" on public.study_groups for select
  using (
    public.is_active_user() and (
      owner_id = auth.uid()
      or course_id is null
      or public.is_enrolled(course_id)
      or public.owns_course(course_id)
      or public.is_group_member(id)
      or public.current_role_is('admin')
    )
  );

drop policy if exists "study_groups insert" on public.study_groups;
create policy "study_groups insert" on public.study_groups for insert
  with check (
    public.is_active_user()
    and owner_id = auth.uid()
    and (course_id is null or public.is_enrolled(course_id) or public.owns_course(course_id))
  );

drop policy if exists "study_groups update" on public.study_groups;
create policy "study_groups update" on public.study_groups for update
  using (owner_id = auth.uid() or public.current_role_is('admin'))
  with check (owner_id = auth.uid() or public.current_role_is('admin'));

drop policy if exists "study_groups delete" on public.study_groups;
create policy "study_groups delete" on public.study_groups for delete
  using (owner_id = auth.uid() or public.current_role_is('admin'));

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
create policy "study_group_members read" on public.study_group_members for select
  using (
    public.is_active_user() and (
      student_id = auth.uid()
      or public.is_group_member(group_id)
      or exists (
        select 1 from public.study_groups g
        where g.id = group_id
          and (g.owner_id = auth.uid() or g.course_id is null or public.is_enrolled(g.course_id) or public.owns_course(g.course_id))
      )
      or public.current_role_is('admin')
    )
  );

drop policy if exists "study_group_members join" on public.study_group_members;
create policy "study_group_members join" on public.study_group_members for insert
  with check (
    public.is_active_user()
    and student_id = auth.uid()
    and exists (
      select 1 from public.study_groups g
      where g.id = group_id
        and (g.owner_id = auth.uid() or g.course_id is null or public.is_enrolled(g.course_id) or public.owns_course(g.course_id))
    )
  );

drop policy if exists "study_group_members leave" on public.study_group_members;
create policy "study_group_members leave" on public.study_group_members for delete
  using (
    student_id = auth.uid()
    or exists (select 1 from public.study_groups g where g.id = group_id and g.owner_id = auth.uid())
    or public.current_role_is('admin')
  );

-- ---------- 4. ACCOUNT SWITCHER TABLES & RPCS ----------
create table if not exists public.linked_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  linked_user_id uuid not null references public.profiles(id) on delete cascade,
  last_verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint linked_accounts_not_self check (owner_user_id <> linked_user_id),
  constraint linked_accounts_unique unique (owner_user_id, linked_user_id)
);

alter table public.linked_accounts enable row level security;

drop policy if exists "linked_accounts read own" on public.linked_accounts;
create policy "linked_accounts read own" on public.linked_accounts
  for select using (owner_user_id = auth.uid());

drop policy if exists "linked_accounts insert own" on public.linked_accounts;
create policy "linked_accounts insert own" on public.linked_accounts
  for insert with check (
    owner_user_id = auth.uid()
    and linked_user_id <> auth.uid()
    and exists (select 1 from public.profiles where id = auth.uid() and status = 'active')
  );

drop policy if exists "linked_accounts update own" on public.linked_accounts;
create policy "linked_accounts update own" on public.linked_accounts
  for update using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid() and linked_user_id <> auth.uid());

drop policy if exists "linked_accounts delete own" on public.linked_accounts;
create policy "linked_accounts delete own" on public.linked_accounts
  for delete using (owner_user_id = auth.uid());

create table if not exists public.account_switch_audit (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references public.profiles(id) on delete cascade,
  target_user_id uuid references public.profiles(id) on delete set null,
  action text not null check (action in ('link', 'unlink', 'switch')),
  outcome text not null check (outcome in ('success', 'denied', 'failed')),
  detail text,
  created_at timestamptz not null default now()
);

alter table public.account_switch_audit enable row level security;

drop policy if exists "account_switch_audit insert own" on public.account_switch_audit;
create policy "account_switch_audit insert own" on public.account_switch_audit
  for insert with check (actor_user_id = auth.uid());

drop policy if exists "account_switch_audit read own or admin" on public.account_switch_audit;
create policy "account_switch_audit read own or admin" on public.account_switch_audit
  for select using (actor_user_id = auth.uid() or public.current_role_is('admin'));

create or replace function public.list_my_linked_accounts()
returns table (
  id uuid, linked_user_id uuid, full_name text, email text,
  role public.user_role, status public.account_status, avatar_url text,
  last_verified_at timestamptz, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select la.id, p.id, p.full_name, p.email, p.role, p.status,
         p.avatar_url, la.last_verified_at, la.created_at
  from public.linked_accounts la
  join public.profiles p on p.id = la.linked_user_id
  where la.owner_user_id = auth.uid()
  order by la.last_verified_at desc, la.created_at desc;
$$;

revoke all on function public.list_my_linked_accounts() from public, anon;
grant execute on function public.list_my_linked_accounts() to authenticated;

create or replace function public.get_my_linked_account(p_linked_user_id uuid)
returns table (
  id uuid, linked_user_id uuid, full_name text, email text,
  role public.user_role, status public.account_status, avatar_url text,
  last_verified_at timestamptz, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select la.id, p.id, p.full_name, p.email, p.role, p.status,
         p.avatar_url, la.last_verified_at, la.created_at
  from public.linked_accounts la
  join public.profiles p on p.id = la.linked_user_id
  where la.owner_user_id = auth.uid()
    and la.linked_user_id = p_linked_user_id
  limit 1;
$$;

revoke all on function public.get_my_linked_account(uuid) from public, anon;
grant execute on function public.get_my_linked_account(uuid) to authenticated;

-- ---------- 5. SEED 3 FULL COMPUTER SCIENCE COURSES FOR babiwill00@gmail.com ----------
do $$
declare
  v_instructor_id uuid;
  v_c1 uuid;
  v_c2 uuid;
  v_c3 uuid;
  v_m uuid;
begin
  -- Locate babiwill00@gmail.com in profiles or auth.users
  select id into v_instructor_id
  from public.profiles
  where lower(email) = 'babiwill00@gmail.com'
  limit 1;

  if v_instructor_id is null then
    select id into v_instructor_id
    from auth.users
    where lower(email) = 'babiwill00@gmail.com'
    limit 1;

    if v_instructor_id is not null then
      insert into public.profiles (id, full_name, email, role, status)
      values (v_instructor_id, 'Instructor (babiwill00)', 'babiwill00@gmail.com', 'instructor', 'active')
      on conflict (id) do update
        set role = 'instructor', status = 'active', email = 'babiwill00@gmail.com';
    end if;
  end if;

  if v_instructor_id is null then
    raise notice 'Account babiwill00@gmail.com was not found in auth.users. Sign up that email first, then re-run this script.';
    return;
  end if;

  -- Ensure babiwill00@gmail.com is an active instructor
  update public.profiles
  set role = 'instructor', status = 'active'
  where id = v_instructor_id;

  -- ================= COURSE 1: Data Structures & Algorithms =================
  select id into v_c1
  from public.courses
  where instructor_id = v_instructor_id and title = 'Data Structures & Algorithms'
  limit 1;

  if v_c1 is null then
    insert into public.courses (
      instructor_id, title, description, category, kind,
      objectives, prerequisites, enrollment, status, min_quiz_score
    ) values (
      v_instructor_id,
      'Data Structures & Algorithms',
      'Master arrays, linked lists, trees, graphs, sorting, and dynamic programming with complexity analysis and hands-on coding exercises.',
      'Computer Science',
      'programming',
      'Analyze Big-O time and space complexity; implement core data structures from scratch; choose optimal algorithms for technical interviews and production systems.',
      'Basic programming experience in Python, JavaScript, Java, or C++.',
      'open',
      'published',
      60
    ) returning id into v_c1;

    -- Module 1
    insert into public.course_modules (course_id, title, position)
    values (v_c1, 'Module 1: Complexity & Linear Structures', 0) returning id into v_m;
    insert into public.lessons (module_id, title, content, position, required) values
      (v_m, 'Asymptotic Notation (Big-O, Theta, Omega)',
       'Learn how to measure algorithm growth independent of hardware. Compare O(1), O(log n), O(n), O(n log n), O(n^2), and O(2^n) with real benchmarks and recurrence examples.', 0, true),
      (v_m, 'Dynamic Arrays & Linked Lists',
       'Understand contiguous memory vs pointer-linked nodes, amortized resizing, insertion/deletion trade-offs, and sentinel node patterns for singly and doubly linked lists.', 1, true),
      (v_m, 'Stacks, Queues & Monotonic Deques',
       'Apply LIFO and FIFO structures to expression parsing, BFS traversal, undo histories, and sliding window maximum problems in O(n) time.', 2, true);

    -- Module 2
    insert into public.course_modules (course_id, title, position)
    values (v_c1, 'Module 2: Hash Tables, Trees & Heaps', 1) returning id into v_m;
    insert into public.lessons (module_id, title, content, position, required) values
      (v_m, 'Hash Functions & Collision Resolution',
       'Explore hash table design, load factors, separate chaining vs open addressing, and how dictionaries achieve average O(1) lookup.', 0, true),
      (v_m, 'Binary Search Trees & Balanced AVL Trees',
       'Implement inorder, preorder, and postorder traversals, BST insert/delete, and tree rotations that guarantee O(log n) worst-case height.', 1, true),
      (v_m, 'Binary Heaps & Priority Queues',
       'Build min-heaps and max-heaps using arrays, implement sift-up/sift-down, and apply priority queues to top-k queries and task scheduling.', 2, true);

    -- Module 3
    insert into public.course_modules (course_id, title, position)
    values (v_c1, 'Module 3: Graphs, Sorting & Dynamic Programming', 2) returning id into v_m;
    insert into public.lessons (module_id, title, content, position, required) values
      (v_m, 'Divide-and-Conquer Sorting: Merge & Quick Sort',
       'Compare stability, memory usage, pivot selection strategies, and worst-case vs average-case performance across Merge Sort, Quick Sort, and Heap Sort.', 0, true),
      (v_m, 'Graph Traversal & Shortest Paths (BFS, DFS, Dijkstra)',
       'Model networks with adjacency lists, detect cycles with DFS, find unweighted shortest paths with BFS, and solve weighted shortest paths with Dijkstra.', 1, true),
      (v_m, 'Dynamic Programming: Memoization & Tabulation',
       'Identify overlapping subproblems and optimal substructure to transform exponential recursion into polynomial DP solutions (knapsack, LCS, coin change).', 2, true);

    insert into public.assignments (course_id, title, instructions, due_at, max_score, allow_resubmit, required) values
      (v_c1, 'Assignment 1: Implement a Min-Heap & LRU Cache',
       'Implement a generic Min-Heap with push, pop, and peek plus an O(1) LRU Cache using a hash map and doubly linked list. Include Big-O analysis and unit tests.',
       now() + interval '14 days', 100, true, true),
      (v_c1, 'Assignment 2: Shortest Path Route Finder',
       'Build a graph loader and implement BFS and Dijkstra to compute shortest routes across a weighted campus map. Compare runtime on sparse vs dense graphs.',
       now() + interval '28 days', 100, true, true);
  end if;

  -- ================= COURSE 2: Database Systems & SQL Engineering =================
  select id into v_c2
  from public.courses
  where instructor_id = v_instructor_id and title = 'Database Systems & SQL Engineering'
  limit 1;

  if v_c2 is null then
    insert into public.courses (
      instructor_id, title, description, category, kind,
      objectives, prerequisites, enrollment, status, min_quiz_score
    ) values (
      v_instructor_id,
      'Database Systems & SQL Engineering',
      'Design normalized relational schemas, write analytical SQL queries, tune B-Tree indexes, and master transactions, concurrency, and PostgreSQL internals.',
      'Computer Science',
      'theory',
      'Model real-world domains in 3NF/BCNF; write complex joins, CTEs, and window functions; diagnose slow queries with EXPLAIN ANALYZE; ensure ACID reliability.',
      'Familiarity with basic tables, spreadsheets, or introductory programming.',
      'open',
      'published',
      60
    ) returning id into v_c2;

    -- Module 1
    insert into public.course_modules (course_id, title, position)
    values (v_c2, 'Module 1: Relational Modeling & Normalization', 0) returning id into v_m;
    insert into public.lessons (module_id, title, content, position, required) values
      (v_m, 'Entity-Relationship Diagrams & Relational Keys',
       'Translate business requirements into ER diagrams with primary keys, foreign keys, composite keys, and cardinality constraints (1:1, 1:N, M:N).', 0, true),
      (v_m, 'Functional Dependencies & 1NF to BCNF',
       'Eliminate update, insert, and delete anomalies by decomposing tables cleanly through First, Second, Third, and Boyce-Codd Normal Forms.', 1, true),
      (v_m, 'Schema Constraints & Referential Integrity',
       'Enforce data quality at the database level with CHECK constraints, UNIQUE indexes, NOT NULL rules, enums, and cascading foreign keys.', 2, true);

    -- Module 2
    insert into public.course_modules (course_id, title, position)
    values (v_c2, 'Module 2: Advanced SQL & Query Patterns', 1) returning id into v_m;
    insert into public.lessons (module_id, title, content, position, required) values
      (v_m, 'Joins, Subqueries & Set Operations',
       'Master INNER, LEFT, RIGHT, FULL OUTER, and CROSS joins alongside correlated subqueries, EXISTS, UNION, INTERSECT, and EXCEPT.', 0, true),
      (v_m, 'Common Table Expressions (CTEs) & Recursion',
       'Structure complex multi-step reports with readable CTEs and traverse hierarchical trees (org charts, categories) using WITH RECURSIVE.', 1, true),
      (v_m, 'Window Functions for Analytics',
       'Calculate running totals, moving averages, rankings (ROW_NUMBER, RANK, DENSE_RANK), and period-over-period comparisons with LAG and LEAD.', 2, true);

    -- Module 3
    insert into public.course_modules (course_id, title, position)
    values (v_c2, 'Module 3: Indexing, Transactions & Security', 2) returning id into v_m;
    insert into public.lessons (module_id, title, content, position, required) values
      (v_m, 'B-Tree, GIN Indexes & EXPLAIN ANALYZE',
       'Read PostgreSQL query execution plans, recognize sequential vs index scans, build composite/partial indexes, and avoid over-indexing write-heavy tables.', 0, true),
      (v_m, 'ACID Properties, Locking & Isolation Levels',
       'Prevent dirty reads, non-repeatable reads, phantom reads, and deadlocks using Read Committed, Repeatable Read, Serializable, and MVCC.', 1, true),
      (v_m, 'Row-Level Security & Least-Privilege Access',
       'Protect multi-tenant applications using PostgreSQL roles, GRANT/REVOKE, parameterized queries, and declarative Row-Level Security policies.', 2, true);

    insert into public.assignments (course_id, title, instructions, due_at, max_score, allow_resubmit, required) values
      (v_c2, 'Assignment 1: University LMS Schema & Normalization',
       'Design an ER diagram and PostgreSQL DDL script for students, instructors, courses, enrollments, and grades normalized to 3NF with full integrity constraints.',
       now() + interval '14 days', 100, true, true),
      (v_c2, 'Assignment 2: Query Tuning & Analytical Report',
       'Write 5 analytical SQL queries using CTEs and window functions, then attach before/after EXPLAIN ANALYZE plans showing at least a 5x speedup via indexing.',
       now() + interval '28 days', 100, true, true);
  end if;

  -- ================= COURSE 3: Operating Systems & Computer Architecture =================
  select id into v_c3
  from public.courses
  where instructor_id = v_instructor_id and title = 'Operating Systems & Computer Architecture'
  limit 1;

  if v_c3 is null then
    insert into public.courses (
      instructor_id, title, description, category, kind,
      objectives, prerequisites, enrollment, status, min_quiz_score
    ) values (
      v_instructor_id,
      'Operating Systems & Computer Architecture',
      'Explore how modern CPUs, memory hierarchies, processes, threads, schedulers, and file systems work together beneath every program you write.',
      'Computer Science',
      'problem_solving',
      'Explain CPU pipelining and caches; coordinate threads safely without deadlocks; calculate page table translations; reason about disk scheduling and I/O.',
      'Basic programming knowledge and familiarity with binary/hexadecimal numbers.',
      'open',
      'published',
      60
    ) returning id into v_c3;

    -- Module 1
    insert into public.course_modules (course_id, title, position)
    values (v_c3, 'Module 1: CPU Architecture & Memory Hierarchy', 0) returning id into v_m;
    insert into public.lessons (module_id, title, content, position, required) values
      (v_m, 'Instruction Set Architecture & Registers',
       'Compare RISC vs CISC design, inspect the fetch-decode-execute cycle, registers, ALU operations, and how high-level code compiles to assembly.', 0, true),
      (v_m, 'Pipelining, Hazards & Branch Prediction',
       'Speed up instruction throughput using multi-stage pipelines and analyze structural, data, and control hazards plus forwarding and stalling.', 1, true),
      (v_m, 'CPU Caches & Spatial/Temporal Locality',
       'Design direct-mapped and set-associative caches, calculate hit rates and AMAT, and learn why cache-friendly arrays outperform pointer chasing.', 2, true);

    -- Module 2
    insert into public.course_modules (course_id, title, position)
    values (v_c3, 'Module 2: Processes, Threads & Concurrency', 1) returning id into v_m;
    insert into public.lessons (module_id, title, content, position, required) values
      (v_m, 'Process Lifecycle, Fork/Exec & Context Switching',
       'Understand process control blocks, address space isolation, system calls, user vs kernel mode, and the cost of saving CPU state.', 0, true),
      (v_m, 'CPU Scheduling Algorithms',
       'Calculate turnaround time, waiting time, and response time for FCFS, Shortest Job First, Round Robin, and Multi-Level Feedback Queues.', 1, true),
      (v_m, 'Mutexes, Semaphores & Deadlock Prevention',
       'Solve race conditions and classic producer-consumer problems using atomic locks, condition variables, and Coffman deadlock conditions.', 2, true);

    -- Module 3
    insert into public.course_modules (course_id, title, position)
    values (v_c3, 'Module 3: Virtual Memory, Storage & File Systems', 2) returning id into v_m;
    insert into public.lessons (module_id, title, content, position, required) values
      (v_m, 'Paging, TLBs & Multi-Level Page Tables',
       'Translate virtual addresses to physical frames, minimize translation overhead with TLBs, and handle page faults gracefully.', 0, true),
      (v_m, 'Page Replacement Policies (FIFO, LRU, Clock)',
       'Evaluate page fault rates on reference strings, recognize Belady''s anomaly, and understand thrashing and working-set models.', 1, true),
      (v_m, 'File Systems, Inodes & Journaling',
       'Examine how Unix-style inodes map files to disk blocks, compare FAT vs ext4, and learn how journaling protects data after power loss.', 2, true);

    insert into public.assignments (course_id, title, instructions, due_at, max_score, allow_resubmit, required) values
      (v_c3, 'Assignment 1: CPU Scheduling Simulator',
       'Simulate FCFS, Round Robin (q=4ms), and SJF on a workload of 8 processes. Output Gantt charts plus average waiting and turnaround times.',
       now() + interval '14 days', 100, true, true),
      (v_c3, 'Assignment 2: Virtual Memory Page Replacement Lab',
       'Implement FIFO, LRU, and Optimal page replacement algorithms and compare total page faults across frame sizes 3, 4, and 5.',
       now() + interval '28 days', 100, true, true);
  end if;

  raise notice 'Successfully verified/seeded 3 Computer Science courses for babiwill00@gmail.com (id: %).', v_instructor_id;
end $$;

notify pgrst, 'reload schema';
