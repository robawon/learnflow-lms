-- =====================================================================
--  13_complete_admin_courses_switcher_fix.sql
--  ONE-SHOT idempotent SQL fix for Supabase SQL Editor:
--    1. Backfills missing profiles + unlocks full admin users list.
--    2. Fixes courses RLS so active instructors/admins can create courses.
--    3. Enables saved linked accounts + audit logs (including switching
--       into admin accounts when verified with real Auth credentials).
--  No service_role required; every policy/RPC enforces auth.uid().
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
      p.requested_role,
      p.department,
      p.study_year,
      p.bio,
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
    f.id,
    f.full_name,
    f.email,
    f.role,
    f.status,
    f.requested_role,
    f.department,
    f.study_year,
    f.bio,
    f.avatar_url,
    f.created_at,
    count(*) over () as total_count
  from filtered f
  order by f.created_at desc nulls last, f.full_name asc
  limit v_limit
  offset v_offset;
end $$;

revoke all on function public.admin_list_users(text, text, text, int, int) from public, anon;
grant execute on function public.admin_list_users(text, text, text, int, int) to authenticated;

-- ---------- 2. COURSES RLS FIX ----------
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
    instructor_id,
    title,
    description,
    category,
    kind,
    objectives,
    prerequisites,
    enrollment,
    min_quiz_score,
    status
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

-- ---------- 3. ACCOUNT SWITCHER TABLES & RPCS ----------
create table if not exists public.linked_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  linked_user_id uuid not null references public.profiles(id) on delete cascade,
  last_verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint linked_accounts_not_self check (owner_user_id <> linked_user_id),
  constraint linked_accounts_unique unique (owner_user_id, linked_user_id)
);

create index if not exists idx_linked_accounts_owner
  on public.linked_accounts (owner_user_id, last_verified_at desc);

alter table public.linked_accounts enable row level security;

drop policy if exists "linked_accounts read own" on public.linked_accounts;
create policy "linked_accounts read own" on public.linked_accounts
  for select using (owner_user_id = auth.uid());

drop policy if exists "linked_accounts insert own" on public.linked_accounts;
create policy "linked_accounts insert own" on public.linked_accounts
  for insert with check (
    owner_user_id = auth.uid()
    and linked_user_id <> auth.uid()
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and status = 'active'
    )
  );

drop policy if exists "linked_accounts update own" on public.linked_accounts;
create policy "linked_accounts update own" on public.linked_accounts
  for update
  using (owner_user_id = auth.uid())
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

create index if not exists idx_account_switch_audit_actor
  on public.account_switch_audit (actor_user_id, created_at desc);

alter table public.account_switch_audit enable row level security;

drop policy if exists "account_switch_audit insert own" on public.account_switch_audit;
create policy "account_switch_audit insert own" on public.account_switch_audit
  for insert with check (actor_user_id = auth.uid());

drop policy if exists "account_switch_audit read own or admin" on public.account_switch_audit;
create policy "account_switch_audit read own or admin" on public.account_switch_audit
  for select using (
    actor_user_id = auth.uid() or public.current_role_is('admin')
  );

-- Returns every account linked by auth.uid() (every link and switch requires live password verification).
create or replace function public.list_my_linked_accounts()
returns table (
  id uuid,
  linked_user_id uuid,
  full_name text,
  email text,
  role public.user_role,
  status public.account_status,
  avatar_url text,
  last_verified_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public as $$
  select
    la.id,
    p.id as linked_user_id,
    p.full_name,
    p.email,
    p.role,
    p.status,
    p.avatar_url,
    la.last_verified_at,
    la.created_at
  from public.linked_accounts la
  join public.profiles p on p.id = la.linked_user_id
  where la.owner_user_id = auth.uid()
  order by la.last_verified_at desc, la.created_at desc;
$$;

revoke all on function public.list_my_linked_accounts() from public, anon;
grant execute on function public.list_my_linked_accounts() to authenticated;

create or replace function public.get_my_linked_account(p_linked_user_id uuid)
returns table (
  id uuid,
  linked_user_id uuid,
  full_name text,
  email text,
  role public.user_role,
  status public.account_status,
  avatar_url text,
  last_verified_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public as $$
  select
    la.id,
    p.id as linked_user_id,
    p.full_name,
    p.email,
    p.role,
    p.status,
    p.avatar_url,
    la.last_verified_at,
    la.created_at
  from public.linked_accounts la
  join public.profiles p on p.id = la.linked_user_id
  where la.owner_user_id = auth.uid()
    and la.linked_user_id = p_linked_user_id
  limit 1;
$$;

revoke all on function public.get_my_linked_account(uuid) from public, anon;
grant execute on function public.get_my_linked_account(uuid) to authenticated;

notify pgrst, 'reload schema';
