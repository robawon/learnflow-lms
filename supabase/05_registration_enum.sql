-- =====================================================================
--  05_registration_enum.sql  |  Add 'rejected' to account_status enum.
--  Run this FIRST on its own before 06_instructor_applications.sql
--  (PostgreSQL requires ALTER TYPE ... ADD VALUE to be committed before use).
-- =====================================================================

alter type public.account_status add value if not exists 'rejected';
