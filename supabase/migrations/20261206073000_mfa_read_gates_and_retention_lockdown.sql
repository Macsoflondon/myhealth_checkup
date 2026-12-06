-- NOT APPLIED. Drafted by Lovable on 06/12/2026 for Claude to review and apply.
-- Closes security findings:
--   lov_finding_286bd8120ca1e875  uploaded_test_results readable before two-step check
--   lov_finding_5ad92364eb2cb232  biomarker_readings readable before two-step check
--   lov_finding_ab11d44be12aceb5  audit_logs readable by an admin without two-step check
--   lov_finding_e08ff9a58a018fbf  admin_activity_log readable by an admin without two-step check
--   lov_finding_78d11fc18601909a  admins can shorten audit retention and erase history
-- Additive only: no existing policy, table, function or cron job is altered.
-- It does not touch personal_health_records_enabled() or any stage 2 gate.

BEGIN;

-- auth.mfa_factors is not readable by `authenticated` on this project
-- (has_table_privilege = false, RLS on), so policies ask through a definer
-- function that answers only for the caller.
CREATE OR REPLACE FUNCTION public.current_user_has_verified_mfa()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.mfa_factors f
    WHERE f.user_id = (SELECT auth.uid())
      AND f.status = 'verified'
  )
$$;
REVOKE EXECUTE ON FUNCTION public.current_user_has_verified_mfa() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_has_verified_mfa() TO authenticated, service_role;

-- Member health rows: a member who has set up two-step sign-in must have
-- completed it in this session. Members without it keep today's access, so
-- nobody is locked out of viewing or deleting their own rows.
-- Restrictive policies intersect the existing owner-only permissive ones.
CREATE POLICY results_read_requires_completed_mfa
ON public.uploaded_test_results AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  (SELECT auth.jwt() ->> 'aal') = 'aal2'
  OR NOT (SELECT public.current_user_has_verified_mfa())
);

CREATE POLICY readings_read_requires_completed_mfa
ON public.biomarker_readings AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  (SELECT auth.jwt() ->> 'aal') = 'aal2'
  OR NOT (SELECT public.current_user_has_verified_mfa())
);

-- audit_logs: admins always need a completed second step. A non-admin
-- reading their own rows needs it only if they have set it up.
CREATE POLICY audit_read_requires_completed_mfa
ON public.audit_logs AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  (SELECT auth.jwt() ->> 'aal') = 'aal2'
  OR (
    NOT (SELECT public.has_role((SELECT auth.uid()), 'admin'))
    AND NOT (SELECT public.current_user_has_verified_mfa())
  )
);

-- admin_activity_log is admin-only, so the second step is always required.
CREATE POLICY admin_activity_read_requires_mfa
ON public.admin_activity_log AS RESTRICTIVE FOR SELECT TO authenticated
USING ((SELECT auth.jwt() ->> 'aal') = 'aal2');

-- Retention periods are operator-governed. No app screen writes this table
-- (checked 06/12/2026: only the generated types reference it), and
-- apply_audit_retention() runs as its owner, so cleanup is unaffected.
REVOKE INSERT, UPDATE, DELETE ON public.audit_retention_policy FROM authenticated, anon;

COMMIT;

-- Acceptance checks after applying:
--  1. Member with a verified factor, aal1 token: SELECT on uploaded_test_results
--     and biomarker_readings returns 0 rows; same member at aal2 sees own rows.
--  2. Member with no factor, aal1: still sees own rows only.
--  3. Admin at aal1: 0 rows from audit_logs and admin_activity_log; at aal2: as before.
--  4. Admin at aal2: INSERT/UPDATE/DELETE on audit_retention_policy fails with
--     permission denied; the weekly retention job still succeeds.
--  5. A second member never sees the first member's rows in any state.
--
-- Rollback:
-- DROP POLICY results_read_requires_completed_mfa ON public.uploaded_test_results;
-- DROP POLICY readings_read_requires_completed_mfa ON public.biomarker_readings;
-- DROP POLICY audit_read_requires_completed_mfa ON public.audit_logs;
-- DROP POLICY admin_activity_read_requires_mfa ON public.admin_activity_log;
-- DROP FUNCTION public.current_user_has_verified_mfa();
-- GRANT INSERT, UPDATE, DELETE ON public.audit_retention_policy TO authenticated;
