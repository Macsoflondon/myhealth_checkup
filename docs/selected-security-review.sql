-- UNAPPLIED REVIEW DRAFT FOR CLAUDE — 06/12/2026.
-- No health-record activation, ownership-policy changes or cron changes.
-- Inspect production policy parity before applying as a new migration.
BEGIN;

-- Restrictive policies intersect every existing permissive SELECT policy.
CREATE POLICY selected_results_read_requires_mfa
ON public.uploaded_test_results AS RESTRICTIVE FOR SELECT TO authenticated
USING ((SELECT auth.jwt() ->> 'aal') = 'aal2');
CREATE POLICY selected_readings_read_requires_mfa
ON public.biomarker_readings AS RESTRICTIVE FOR SELECT TO authenticated
USING ((SELECT auth.jwt() ->> 'aal') = 'aal2');
CREATE POLICY selected_audit_read_requires_mfa
ON public.audit_logs AS RESTRICTIVE FOR SELECT TO authenticated
USING ((SELECT auth.jwt() ->> 'aal') = 'aal2');
CREATE POLICY selected_admin_activity_read_requires_mfa
ON public.admin_activity_log AS RESTRICTIVE FOR SELECT TO authenticated
USING ((SELECT auth.jwt() ->> 'aal') = 'aal2');

-- Retention is operator-governed, not editable by application administrators.
-- This also prevents changing source/time_column or deleting policy rows.
REVOKE INSERT, UPDATE, DELETE ON public.audit_retention_policy FROM authenticated;
COMMIT;

-- Acceptance: AAL1 owner/admin SELECT returns zero rows; AAL2 owner/admin
-- retains the existing authorised rows; other users still see no records.
-- AAL2 admin INSERT/UPDATE/DELETE of retention policy must fail; scheduled
-- service-role cleanup must keep its existing access and retention periods.
-- Verify existing signed file URLs cannot be newly issued at AAL1; existing
-- links remain bearer capabilities until expiry. No storage changes here.

-- Rollback (operator only):
-- DROP POLICY selected_results_read_requires_mfa ON public.uploaded_test_results;
-- DROP POLICY selected_readings_read_requires_mfa ON public.biomarker_readings;
-- DROP POLICY selected_audit_read_requires_mfa ON public.audit_logs;
-- DROP POLICY selected_admin_activity_read_requires_mfa ON public.admin_activity_log;
-- GRANT INSERT, UPDATE, DELETE ON public.audit_retention_policy TO authenticated;