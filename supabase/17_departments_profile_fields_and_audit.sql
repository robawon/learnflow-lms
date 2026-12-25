-- =====================================================================
--  17_departments_profile_fields_and_audit.sql
--  Run AFTER 16_role_department_head_enum.sql has committed.
--  Adds:
--    - public.departments
--    - profiles: department_id, user_code, contact_email,
--                must_change_password, created_by
--    - courses.department_id
--    - public.course_instructors (owner | co)
--    - public.platform_settings & public.id_counters
--    - public.next_user_code(role, year)
--    - public.audit_log (append-only)
--    - Safe idempotent backfill preserving all existing data
--    - Updated admin_list_users() supporting department_head & user_code
-- =====================================================================

-- ---------- 1. DEPARTMENTS ----------
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint departments_code_format check (char_length(trim(code)) between 2 and 16),
  constraint departments_name_nonempty check (char_length(trim(name)) >= 2)
);

create unique index if not exists idx_departments_code_upper
  on public.departments (upper(trim(code)));

create unique index if not exists idx_departments_name_lower
  on public.departments (lower(trim(name)));

-- ---------- 2. PROFILE & COURSE COLUMNS ----------
alter table public.profiles
  add column if not exists department_id uuid references public.departments(id) on delete set null,
  add column if not exists user_code text,
  add column if not exists contact_email text,
  add column if not exists must_change_password boolean not null default false,
  add column if not exists created_by uuid references public.profiles(id) on delete set null;

create unique index if not exists idx_profiles_user_code_upper
  on public.profiles (upper(trim(user_code)))
  where user_code is not null and trim(user_code) <> '';

create index if not exists idx_profiles_department_id
  on public.profiles (department_id);

alter table public.courses
  add column if not exists department_id uuid references public.departments(id) on delete set null;

create index if not exists idx_courses_department_id
  on public.courses (department_id);

-- ---------- 3. COURSE INSTRUCTORS (OWNER | CO) ----------
create table if not exists public.course_instructors (
  course_id uuid not null references public.courses(id) on delete cascade,
  instructor_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'co')),
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (course_id, instructor_id)
);

create index if not exists idx_course_instructors_instructor
  on public.course_instructors (instructor_id);

-- ---------- 4. PLATFORM SETTINGS & ATOMIC ID COUNTERS ----------
create table if not exists public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (key, value)
values
  (
    'id_patterns',
    '{
      "admin": "ADM-{SEQ3}",
      "department_head": "DH-{SEQ3}",
      "instructor": "INS-{SEQ3}",
      "student": "{SEQ4}/{YY}",
      "email_domain": "learnflow.local"
    }'::jsonb
  ),
  (
    'account_switcher',
    '{"max_remembered": 5}'::jsonb
  ),
  (
    'at_risk_defaults',
    '{"inactive_days": 7, "min_average_percent": 50, "missed_deadlines": 2}'::jsonb
  )
on conflict (key) do nothing;

create table if not exists public.id_counters (
  scope text primary key,
  last_value bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- Generates the next unique institutional user_code atomically.
create or replace function public.next_user_code(
  p_role public.user_role,
  p_year integer default extract(year from now())::integer
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yy text := lpad((p_year % 100)::text, 2, '0');
  v_scope text;
  v_seq bigint;
  v_patterns jsonb;
  v_pattern text;
  v_code text;
begin
  -- Restrict direct RPC execution to admins (or SQL editor where auth.uid() is null).
  if auth.uid() is not null and not public.current_role_is('admin') then
    raise exception 'Only administrators may generate user codes';
  end if;

  select value into v_patterns from public.platform_settings where key = 'id_patterns';

  if p_role = 'student' then
    v_scope := 'student:' || v_yy;
    v_pattern := coalesce(v_patterns->>'student', '{SEQ4}/{YY}');
  elsif p_role = 'instructor' then
    v_scope := 'instructor';
    v_pattern := coalesce(v_patterns->>'instructor', 'INS-{SEQ3}');
  elsif p_role = 'department_head' then
    v_scope := 'department_head';
    v_pattern := coalesce(v_patterns->>'department_head', 'DH-{SEQ3}');
  else
    v_scope := 'admin';
    v_pattern := coalesce(v_patterns->>'admin', 'ADM-{SEQ3}');
  end if;

  loop
    insert into public.id_counters (scope, last_value, updated_at)
    values (v_scope, 1, now())
    on conflict (scope) do update
      set last_value = public.id_counters.last_value + 1,
          updated_at = now()
    returning last_value into v_seq;

    v_code := v_pattern;
    v_code := replace(v_code, '{SEQ4}', lpad(v_seq::text, 4, '0'));
    v_code := replace(v_code, '{SEQ3}', lpad(v_seq::text, 3, '0'));
    v_code := replace(v_code, '{SEQ}', v_seq::text);
    v_code := replace(v_code, '{YYYY}', p_year::text);
    v_code := replace(v_code, '{YY}', v_yy);

    exit when not exists (
      select 1 from public.profiles where upper(trim(user_code)) = upper(trim(v_code))
    );
  end loop;

  return v_code;
end $$;

revoke all on function public.next_user_code(public.user_role, integer) from public, anon;
grant execute on function public.next_user_code(public.user_role, integer) to authenticated;

-- ---------- 5. AUDIT LOG (APPEND-ONLY) ----------
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_log_created_at
  on public.audit_log (created_at desc);

create index if not exists idx_audit_log_actor
  on public.audit_log (actor_id, created_at desc);

create index if not exists idx_audit_log_entity
  on public.audit_log (entity_type, entity_id);

-- ---------- 6. SAFE IDEMPOTENT BACKFILL ----------
-- 6a. Ensure default department exists (Computer Science / CS).
insert into public.departments (name, code)
values ('Computer Science', 'CS')
on conflict (upper(trim(code))) do nothing;

-- 6b. Assign default department to existing courses and profiles missing department_id.
do $$
declare
  v_default_dept uuid;
  v_profile record;
  v_year integer;
begin
  select id into v_default_dept
  from public.departments
  where upper(trim(code)) = 'CS'
  limit 1;

  if v_default_dept is not null then
    update public.courses
    set department_id = v_default_dept
    where department_id is null;

    update public.profiles
    set department_id = v_default_dept
    where department_id is null;
  end if;

  -- Preserve existing emails as contact_email when missing.
  update public.profiles
  set contact_email = email
  where contact_email is null and email is not null;

  -- Ensure existing accounts are NOT locked out with forced password change.
  update public.profiles
  set must_change_password = false
  where must_change_password is null;

  -- Backfill unique user_code for every existing profile lacking one.
  for v_profile in
    select id, role, created_at
    from public.profiles
    where user_code is null or trim(user_code) = ''
    order by created_at asc, id asc
  loop
    v_year := extract(year from coalesce(v_profile.created_at, now()))::integer;
    update public.profiles
    set user_code = public.next_user_code(v_profile.role, v_year)
    where id = v_profile.id;
  end loop;
end $$;

-- 6c. Backfill course_instructors (owner) for every existing course.
insert into public.course_instructors (course_id, instructor_id, role)
select c.id, c.instructor_id, 'owner'
from public.courses c
where c.instructor_id is not null
  and exists (select 1 from public.profiles p where p.id = c.instructor_id)
on conflict (course_id, instructor_id) do nothing;

-- ---------- 7. ROW LEVEL SECURITY ----------
alter table public.departments        enable row level security;
alter table public.course_instructors enable row level security;
alter table public.platform_settings  enable row level security;
alter table public.id_counters        enable row level security;
alter table public.audit_log          enable row level security;

-- departments: signed-in users can read; admins manage.
drop policy if exists "departments authenticated read" on public.departments;
create policy "departments authenticated read" on public.departments
  for select using (auth.uid() is not null);

drop policy if exists "departments admin insert" on public.departments;
create policy "departments admin insert" on public.departments
  for insert with check (public.current_role_is('admin'));

drop policy if exists "departments admin update" on public.departments;
create policy "departments admin update" on public.departments
  for update using (public.current_role_is('admin'))
  with check (public.current_role_is('admin'));

drop policy if exists "departments admin delete" on public.departments;
create policy "departments admin delete" on public.departments
  for delete using (public.current_role_is('admin'));

-- course_instructors: owner/co, dept head of course, or admin can read; admin or dept head manages (full dept-head scoping added in 21_...).
drop policy if exists "course_instructors read" on public.course_instructors;
create policy "course_instructors read" on public.course_instructors
  for select using (
    instructor_id = auth.uid()
    or public.owns_course(course_id)
    or public.current_role_is('admin')
    or public.is_enrolled(course_id)
  );

drop policy if exists "course_instructors admin write" on public.course_instructors;
create policy "course_instructors admin write" on public.course_instructors
  for all using (public.current_role_is('admin'))
  with check (public.current_role_is('admin'));

-- platform_settings: admin read/write only.
drop policy if exists "platform_settings admin all" on public.platform_settings;
create policy "platform_settings admin all" on public.platform_settings
  for all using (public.current_role_is('admin'))
  with check (public.current_role_is('admin'));

-- id_counters: admin read/write only (normal RPC uses security definer).
drop policy if exists "id_counters admin all" on public.id_counters;
create policy "id_counters admin all" on public.id_counters
  for all using (public.current_role_is('admin'))
  with check (public.current_role_is('admin'));

-- audit_log: admins read all; authenticated users may append only their own actor_id rows (no update/delete).
drop policy if exists "audit_log admin read" on public.audit_log;
create policy "audit_log admin read" on public.audit_log
  for select using (public.current_role_is('admin'));

drop policy if exists "audit_log insert own" on public.audit_log;
create policy "audit_log insert own" on public.audit_log
  for insert with check (
    auth.uid() is not null
    and actor_id = auth.uid()
  );

-- ---------- 8. UPDATED admin_list_users() RPC ----------
-- Drop old signature so return columns can include department_id, user_code, contact_email, must_change_password, created_by.
drop function if exists public.admin_list_users(text, text, text, int, int);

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
  contact_email text,
  user_code text,
  role public.user_role,
  status public.account_status,
  requested_role text,
  department text,
  department_id uuid,
  study_year text,
  bio text,
  avatar_url text,
  must_change_password boolean,
  created_by uuid,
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
  v_role text := case
    when p_role in ('student', 'instructor', 'department_head', 'admin') then p_role
    else null
  end;
  v_status text := case
    when p_status in ('active', 'pending', 'rejected', 'suspended') then p_status
    else null
  end;
  v_limit int := greatest(1, least(500, coalesce(p_limit, 100)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
begin
  if auth.uid() is null or not public.current_role_is('admin') then
    raise exception 'Only active administrators can list all users';
  end if;

  return query
  select
    p.id,
    p.full_name,
    p.email,
    p.contact_email,
    p.user_code,
    p.role,
    p.status,
    p.requested_role::text,
    p.department,
    p.department_id,
    p.study_year,
    p.bio,
    p.avatar_url,
    p.must_change_password,
    p.created_by,
    p.created_at,
    count(*) over () as total_count
  from public.profiles p
  where
    (v_role is null or p.role::text = v_role)
    and (v_status is null or p.status::text = v_status)
    and (
      v_search is null
      or p.full_name ilike '%' || v_search || '%'
      or coalesce(p.email, '') ilike '%' || v_search || '%'
      or coalesce(p.contact_email, '') ilike '%' || v_search || '%'
      or coalesce(p.user_code, '') ilike '%' || v_search || '%'
    )
  order by p.created_at desc nulls last, p.id asc
  limit v_limit
  offset v_offset;
end $$;

revoke all on function public.admin_list_users(text, text, text, int, int) from public, anon;
grant execute on function public.admin_list_users(text, text, text, int, int) to authenticated;

notify pgrst, 'reload schema';
