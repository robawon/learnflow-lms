-- =====================================================================
--  12_fix_courses_rls_and_switcher.sql
--  Fixes course creation RLS ("new row violates row-level security policy
--  for table courses") and ensures account switcher tables/RPCs exist.
--  No service_role used; every RPC checks auth.uid() and active role.
-- =====================================================================

-- ---------- 1. COURSES RLS FIX ----------
-- Ensure active-user & role helpers exist even if 06 was skipped.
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

alter table public.courses enable row level security;

-- Direct instructor_id = auth.uid() avoids INSERT ... RETURNING visibility issues.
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

-- Scoped RPC fallback for creating draft courses strictly as the caller's verified account.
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

-- ---------- 2. ACCOUNT SWITCHER TABLES & RPCS (IDEMPOTENT) ----------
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
