-- =====================================================================
--  19_account_requests.sql
--  Run AFTER 18_disable_self_signup_guard.sql.
--  Adds department-head account request queues (never stores passwords).
-- =====================================================================

create table if not exists public.account_requests (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete restrict,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  role public.user_role not null check (role in ('student', 'instructor', 'department_head')),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'completed', 'partially_completed', 'rejected')),
  note text,
  review_note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_account_requests_dept
  on public.account_requests (department_id, created_at desc);

create index if not exists idx_account_requests_status
  on public.account_requests (status, created_at desc);

create table if not exists public.account_request_rows (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.account_requests(id) on delete cascade,
  full_name text not null,
  contact_email text,
  study_year text,
  section text,
  role public.user_role not null check (role in ('student', 'instructor', 'department_head')),
  status text not null default 'pending'
    check (status in ('pending', 'created', 'skipped', 'failed')),
  created_user_id uuid references public.profiles(id) on delete set null,
  user_code text,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists idx_account_request_rows_request
  on public.account_request_rows (request_id, created_at asc);

-- Helper: true when caller is an active department_head assigned to the given department.
create or replace function public.is_department_head_of(p_department_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'department_head'
      and p.status = 'active'
      and p.department_id = p_department_id
  );
$$;

revoke all on function public.is_department_head_of(uuid) from public, anon;
grant execute on function public.is_department_head_of(uuid) to authenticated;

-- ---------- ROW LEVEL SECURITY ----------
alter table public.account_requests enable row level security;
alter table public.account_request_rows enable row level security;

drop policy if exists "account_requests read" on public.account_requests;
create policy "account_requests read" on public.account_requests
  for select using (
    public.current_role_is('admin')
    or public.is_department_head_of(department_id)
    or requested_by = auth.uid()
  );

drop policy if exists "account_requests dept head insert" on public.account_requests;
create policy "account_requests dept head insert" on public.account_requests
  for insert with check (
    requested_by = auth.uid()
    and (
      public.is_department_head_of(department_id)
      or public.current_role_is('admin')
    )
  );

drop policy if exists "account_requests admin update" on public.account_requests;
create policy "account_requests admin update" on public.account_requests
  for update using (public.current_role_is('admin'))
  with check (public.current_role_is('admin'));

drop policy if exists "account_requests delete" on public.account_requests;
create policy "account_requests delete" on public.account_requests
  for delete using (
    public.current_role_is('admin')
    or (requested_by = auth.uid() and status = 'pending')
  );

drop policy if exists "account_request_rows read" on public.account_request_rows;
create policy "account_request_rows read" on public.account_request_rows
  for select using (
    exists (
      select 1 from public.account_requests r
      where r.id = request_id
        and (
          public.current_role_is('admin')
          or public.is_department_head_of(r.department_id)
          or r.requested_by = auth.uid()
        )
    )
  );

drop policy if exists "account_request_rows insert" on public.account_request_rows;
create policy "account_request_rows insert" on public.account_request_rows
  for insert with check (
    exists (
      select 1 from public.account_requests r
      where r.id = request_id
        and r.status = 'pending'
        and (
          public.current_role_is('admin')
          or (r.requested_by = auth.uid() and public.is_department_head_of(r.department_id))
        )
    )
  );

drop policy if exists "account_request_rows admin update" on public.account_request_rows;
create policy "account_request_rows admin update" on public.account_request_rows
  for update using (public.current_role_is('admin'))
  with check (public.current_role_is('admin'));

notify pgrst, 'reload schema';
