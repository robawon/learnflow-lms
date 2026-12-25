-- =====================================================================
--  11_admin_list_all_users.sql  |  Ensure admins always see every user
--  Run AFTER 06_instructor_applications.sql (and 09_ensure_profile_rpc.sql).
--  No service_role required: enforces active admin check via auth.uid().
-- =====================================================================

-- ---------- HELPERS (safe if 02_security.sql was skipped) ----------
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

-- 1. Backfill any auth.users accounts that are missing a public.profiles row.
--    Always inserts role = 'student' so no account can self-elevate.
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

-- 2. Re-assert the profiles SELECT policy so active admins can read every row.
drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select
  using (
    id = auth.uid()
    or public.current_role_is('admin')
    or public.teaches_student(id)
  );

-- 3. Scoped admin-only RPC returning all matching profiles plus exact total_count.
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

notify pgrst, 'reload schema';
