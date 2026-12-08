-- NOT APPLIED. Draft for Claude to review, then record/apply as a migration.
-- The migration-history folder refused creating an unapplied migration file.
-- Owner: support@myhealthcheckup.co.uk, verified existing admin with MFA.
-- Read-only checks on 08/12/2026 found exactly one other admin and no moderators.
-- Revokes other ADMIN ROLES only, not accounts or personal records.
-- Public catalogue, service-role operations, MFA and clinical flags stay unchanged.
-- Before application: verify owner sign-in + MFA and review role audit triggers.
-- Also disable public sign-ups in Supabase Auth settings and review existing
-- member sessions/APIs. Removing /auth does not disable the external Auth API.

BEGIN;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM auth.users u
    JOIN public.user_roles r ON r.user_id = u.id AND r.role = 'admin'
    WHERE u.id = 'd9f18008-53f2-4bc5-a034-a12954445370'::uuid
      AND lower(u.email) = 'support@myhealthcheckup.co.uk'
      AND u.email_confirmed_at IS NOT NULL
      AND EXISTS (SELECT 1 FROM auth.mfa_factors f
                  WHERE f.user_id = u.id AND f.status = 'verified')
  ) THEN
    RAISE EXCEPTION 'Launch owner must be a verified admin with MFA';
  END IF;
END;
$$;

-- Private rollback snapshot; never exposed through the Data API.
CREATE TABLE private.launch_admin_role_backup (
  user_id uuid PRIMARY KEY,
  role public.app_role NOT NULL
);
REVOKE ALL ON private.launch_admin_role_backup FROM PUBLIC, anon, authenticated;
GRANT ALL ON private.launch_admin_role_backup TO service_role;
ALTER TABLE private.launch_admin_role_backup ENABLE ROW LEVEL SECURITY;

INSERT INTO private.launch_admin_role_backup (user_id, role)
SELECT user_id, role FROM public.user_roles
WHERE role = 'admin'
  AND user_id <> 'd9f18008-53f2-4bc5-a034-a12954445370'::uuid;

DELETE FROM public.user_roles
WHERE role = 'admin'
  AND user_id <> 'd9f18008-53f2-4bc5-a034-a12954445370'::uuid;

-- Owner needs their role at aal1 to enter the existing MFA flow.
CREATE POLICY launch_owner_roles_only ON public.user_roles
AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT auth.uid()) = 'd9f18008-53f2-4bc5-a034-a12954445370'::uuid)
WITH CHECK ((SELECT auth.uid()) = 'd9f18008-53f2-4bc5-a034-a12954445370'::uuid);

CREATE POLICY launch_owner_profiles_only ON public.user_profiles
AS RESTRICTIVE FOR ALL TO authenticated
USING (
  (SELECT auth.uid()) = 'd9f18008-53f2-4bc5-a034-a12954445370'::uuid
  AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
)
WITH CHECK (
  (SELECT auth.uid()) = 'd9f18008-53f2-4bc5-a034-a12954445370'::uuid
  AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
);

CREATE POLICY launch_owner_orders_only ON public.orders
AS RESTRICTIVE FOR ALL TO authenticated
USING (
  (SELECT auth.uid()) = 'd9f18008-53f2-4bc5-a034-a12954445370'::uuid
  AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
)
WITH CHECK (
  (SELECT auth.uid()) = 'd9f18008-53f2-4bc5-a034-a12954445370'::uuid
  AND (SELECT auth.jwt() ->> 'aal') = 'aal2'
);
COMMIT;

-- Acceptance after application:
-- 1. Only owner UUID has an admin role; no moderator roles exist.
-- 2. Owner aal1 reads their role, not profiles/orders/admin data.
-- 3. Owner aal2 reaches /control and authorised operations succeed.
-- 4. Former admin at aal1 AND aal2 fails role-checked RPCs/edge handlers;
--    direct role/profile/order reads return no rows. Use real test sessions.
-- 5. Public catalogue, guest test finder and booking links still work.
-- 6. Confirm sign-ups disabled; review other member sessions/APIs before
--    claiming all account access is disabled. This draft gates admin access
--    and these three tables; it does not disable every member API.
-- Rollback, only after explicitly approving restoration of non-owner access:
-- BEGIN;
-- DROP POLICY launch_owner_orders_only ON public.orders;
-- DROP POLICY launch_owner_profiles_only ON public.user_profiles;
-- DROP POLICY launch_owner_roles_only ON public.user_roles;
-- INSERT INTO public.user_roles (user_id, role)
-- SELECT user_id, role FROM private.launch_admin_role_backup
-- ON CONFLICT (user_id, role) DO NOTHING;
-- DROP TABLE private.launch_admin_role_backup;
-- COMMIT;