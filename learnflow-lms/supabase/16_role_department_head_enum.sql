-- =====================================================================
--  16_role_department_head_enum.sql
--  Run this file ALONE FIRST in Supabase SQL Editor.
--  PostgreSQL requires ALTER TYPE ... ADD VALUE to be committed in its
--  own transaction before any function, policy, or row references it.
-- =====================================================================

alter type public.user_role add value if not exists 'department_head';
