-- has_role() answers a signed-in caller about their own account only.
-- (Platform audit of 30/12/2026: cc-security-25.)
--
-- Why: private.has_role(_user_id, _role) looked the role up for the id it was
-- given, and for the admin role then checked the two-step level of whoever
-- called. So an admin with a two-step session could ask whether any other
-- user id is an admin, and any signed-in user could ask which other roles
-- another account holds. public.has_role() is the wrapper the Data API exposes.
--
-- After this a call from a signed-in session about another account answers
-- false. Nothing else changes: the body below is the one migration
-- 20261228092720 left, with that one check added at the top.
--
-- Who calls it, read on 30/12/2026 before this was written:
--   - 142 row level security policies. Each passes auth.uid(): 137 as
--     (SELECT auth.uid() AS uid) and 5 with that wrapped once more. None
--     passes a column or another id.
--   - 24 database functions. Each passes auth.uid(), or a variable set from
--     it on the line that declares it (admin_confirm_test_categories,
--     admin_request_price_sync, admin_set_category_rule).
--   - No view.
--   - The site server (require-admin-mfa.ts, alert-test.functions.ts,
--     test-mapper.functions.ts), the MCP tools (mcp/admin-guard.ts) and the
--     edge functions that check an admin (_shared/admin-access.ts, os-plugins,
--     soc-action, soc-cluster, siem-export, audit-biomarkers,
--     encryption-status, check-leaked-password-protection, indexnow-submit,
--     goodbody-scraper, purge-and-rescrape, run-all-scrapers,
--     sync-apify-data): each asks about the user id of the token it sends
--     the question with.
-- So no caller depends on asking about someone else.
--
-- A call from the service role or a database session is unchanged: it still
-- gets the answer for any id (false for admin, which needs a two-step
-- session). A visitor cannot reach the private schema today
-- (has_schema_privilege('anon', 'private', 'USAGE') is false), and is now
-- answered no by the function itself as well.
--
-- Live data: none changed.
--
-- Undo: run the definition in 20261228092720_e3c22d0e-d434-4e83-bf13-50b5d980402b.sql again.

CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _has boolean;
  _aal text;
  _caller uuid;
  _visitor boolean;
BEGIN
  -- A signed-in caller is answered about their own account only. The two-step
  -- level read below belongs to the caller, so it says nothing about anyone
  -- else. A visitor has no account, so is answered no about any.
  BEGIN
    _caller := auth.uid();
    _visitor := coalesce(auth.jwt() ->> 'role', '') = 'anon';
  EXCEPTION WHEN OTHERS THEN
    _caller := NULL;
    _visitor := false;
  END;
  IF (_caller IS NOT NULL OR _visitor) AND _user_id IS DISTINCT FROM _caller THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  ) INTO _has;

  IF NOT _has THEN
    RETURN false;
  END IF;

  -- A suspended or deleted account keeps no role.
  IF EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE user_id = _user_id
      AND account_status <> 'active'
  ) THEN
    RETURN false;
  END IF;

  IF _role = 'admin'::public.app_role THEN
    BEGIN
      _aal := (auth.jwt() ->> 'aal');
    EXCEPTION WHEN OTHERS THEN
      _aal := NULL;
    END;
    IF _aal IS DISTINCT FROM 'aal2' THEN
      RETURN false;
    END IF;
  END IF;

  RETURN true;
END;
$function$;
