-- NOT APPLIED. Drafted by Lovable on 08/12/2026 for Claude to review and apply.
-- Closes security findings:
--   lov_finding_42f0a3d6c2295647  user_profiles readable before the second sign-in step
--   lov_finding_77b0d82fa92ac50b  orders readable before the second sign-in step
-- Additive only: two restrictive SELECT policies. No existing policy, table,
-- function or cron job is altered. Uses public.current_user_has_verified_mfa()
-- from 20261206073000.
--
-- Rule (same as the member health tables): a caller who has set up two-step
-- sign-in must have completed it in this session. Callers without a verified
-- factor keep today's access. Admins are already refused below aal2 by
-- private.has_role, so their own-row read is the only path this narrows.
--
-- Review before applying: 20261208050450 left both tables ungated on purpose.
-- Confirm nothing in the aal1 step-up path needs a user_profiles row
-- (src/api/supabase/users.api.ts lines 51, 87, 161): at aal1 the read will
-- return zero rows rather than an error, so a "create profile if missing"
-- path would attempt an insert and hit the unique user_id constraint.

CREATE POLICY user_profiles_read_requires_completed_mfa
ON public.user_profiles AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  (SELECT auth.jwt() ->> 'aal') = 'aal2'
  OR NOT (SELECT public.current_user_has_verified_mfa())
);

CREATE POLICY orders_read_requires_completed_mfa
ON public.orders AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  (SELECT auth.jwt() ->> 'aal') = 'aal2'
  OR NOT (SELECT public.current_user_has_verified_mfa())
);

-- Acceptance checks (simulated sessions):
--   1. Member with a verified factor at aal1: 0 rows from user_profiles and orders.
--   2. Same member at aal2: own rows only.
--   3. Member with no factor at aal1: own rows only (unchanged).
--   4. Sign-in then step-up in the browser still reaches /portal with the profile shown.
--
-- Rollback:
--   DROP POLICY IF EXISTS user_profiles_read_requires_completed_mfa ON public.user_profiles;
--   DROP POLICY IF EXISTS orders_read_requires_completed_mfa ON public.orders;
