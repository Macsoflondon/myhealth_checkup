-- Applied by Claude on 08/12/2026 as version 20261208050416. Drafted by Lovable.
--
-- Security finding lov_finding_0c16edf8b374e90d: an administrator whose session
-- has not completed the two-step check (aal1) can read public.scraper_alerts
-- directly, because "Admins can view scraper alerts" checks the admin role only.
-- The page hides the alerts until the check is done; the table must enforce it.
--
-- Additive only: one restrictive SELECT policy. Admins are the only readers of
-- this table, so nobody else is affected. service_role bypasses RLS, so the
-- scraper pipeline keeps writing and reading alerts as before.
--
-- This is the scraper_alerts part of 20261208050450 on its own, applied first.
-- 20261208050450 skips a policy that already exists.
--
-- Defence in depth: private.has_role already returns false for the admin role
-- unless the JWT is aal2, so this read was already refused at aal1.

BEGIN;

DROP POLICY IF EXISTS scraper_alerts_read_requires_mfa ON public.scraper_alerts;

CREATE POLICY scraper_alerts_read_requires_mfa
ON public.scraper_alerts AS RESTRICTIVE FOR SELECT TO authenticated
USING ((SELECT auth.jwt() ->> 'aal') = 'aal2');

COMMIT;

-- Checks to run after applying:
--  1. Admin at aal1: SELECT count(*) FROM public.scraper_alerts returns 0.
--  2. Admin at aal2: the same query returns every row, and /control/notifications lists alerts.
--  3. Admin at aal2 can still acknowledge an alert (UPDATE).
--
-- Rollback:
-- DROP POLICY scraper_alerts_read_requires_mfa ON public.scraper_alerts;
