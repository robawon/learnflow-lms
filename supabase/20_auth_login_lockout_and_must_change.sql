-- =====================================================================
--  20_auth_login_lockout_and_must_change.sql
--  Run AFTER 19_account_requests.sql.
--  Adds:
--    - public.login_attempts (progressive lockout tracking; backend-only)
--    - public.complete_password_change() RPC so users can safely clear
--      must_change_password AFTER updating their password in Supabase Auth.
-- =====================================================================

create table if not exists public.login_attempts (
  identifier_key text primary key,
  failed_count integer not null default 0,
  locked_until timestamptz,
  last_attempt_at timestamptz not null default now()
);

-- Strictly deny direct browser/anon/authenticated access.
-- Only the backend isolated service_role module reads/writes this table.
alter table public.login_attempts enable row level security;

revoke all on table public.login_attempts from public, anon, authenticated;

-- Clears must_change_password strictly for the signed-in caller.
-- Because protect_profile_columns() blocks direct column edits, this RPC
-- is the only non-admin path to clear the flag after a real password change.
create or replace function public.complete_password_change()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.profiles
  set must_change_password = false
  where id = v_uid
  returning * into v_profile;

  if not found then
    raise exception 'Profile not found';
  end if;

  return v_profile;
end $$;

revoke all on function public.complete_password_change() from public, anon;
grant execute on function public.complete_password_change() to authenticated;

-- Allow backend service_role (where auth.uid() is null) to call next_user_code() safely.
-- Existing check in 17_...sql already permits auth.uid() is null.

notify pgrst, 'reload schema';
