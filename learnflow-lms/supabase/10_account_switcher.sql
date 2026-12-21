-- =====================================================================
--  10_account_switcher.sql  |  Secure Account Switcher & Audit Logging
--  Run AFTER 09_ensure_profile_rpc.sql.
--  Stores NO passwords and NO refresh tokens; every link and switch is
--  verified live against Supabase Auth and current profiles status/role.
-- =====================================================================

-- Stores verified account links owned by a signed-in user.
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
    and exists (select 1 from public.profiles where id = auth.uid() and status = 'active')
  );

drop policy if exists "linked_accounts update own" on public.linked_accounts;
create policy "linked_accounts update own" on public.linked_accounts
  for update
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid() and linked_user_id <> auth.uid());

drop policy if exists "linked_accounts delete own" on public.linked_accounts;
create policy "linked_accounts delete own" on public.linked_accounts
  for delete using (owner_user_id = auth.uid());

-- Append-only audit log for account link, unlink, and switch events.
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

-- Returns live profile metadata for the caller's linked accounts without exposing unrelated profiles.
-- Non-admin callers never see linked admin targets (defense in depth against privilege escalation).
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
    and (
      public.current_role_is('admin')
      or p.role <> 'admin'
    )
  order by la.last_verified_at desc, la.created_at desc;
$$;

revoke all on function public.list_my_linked_accounts() from public, anon;
grant execute on function public.list_my_linked_accounts() to authenticated;

-- Returns a single linked account's live profile metadata only if it belongs to auth.uid().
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
    and (
      public.current_role_is('admin')
      or p.role <> 'admin'
    )
  limit 1;
$$;

revoke all on function public.get_my_linked_account(uuid) from public, anon;
grant execute on function public.get_my_linked_account(uuid) to authenticated;

notify pgrst, 'reload schema';
