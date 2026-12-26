-- =====================================================================
--  24_fix_function_grants.sql
--  Run AFTER 23_automatic_study_plan.sql.
--  Fixes: "permission denied for function is_department_head_of_course"
--  (and prevents the same RLS error for is_department_head_of).
--
--  Why this happened:
--  Public/anonymous reads on `courses` (and authenticated reads on tables
--  referencing these helpers in RLS policies) evaluate policies containing
--  `is_department_head_of_course(id)` and `is_department_head_of(dept_id)`.
--  Because PostgreSQL does not guarantee short-circuiting of OR clauses in
--  RLS policies, revoking EXECUTE from `anon` caused queries to fail even
--  for published public courses.
--
--  Security:
--  Both helpers return strictly `false` when `auth.uid()` is null (`anon`),
--  so allowing EXECUTE is safe and matches `owns_course`, `is_enrolled`,
--  `teaches_student`, and `current_role_is`.
-- =====================================================================

grant execute on function public.is_department_head_of_course(uuid) to anon, authenticated, service_role;
grant execute on function public.is_department_head_of(uuid) to anon, authenticated, service_role;

grant execute on function public.owns_course(uuid) to anon, authenticated, service_role;
grant execute on function public.is_enrolled(uuid) to anon, authenticated, service_role;
grant execute on function public.teaches_student(uuid) to anon, authenticated, service_role;
grant execute on function public.current_role_is(public.user_role) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
