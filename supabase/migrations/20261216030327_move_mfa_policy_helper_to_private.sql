-- Restored verbatim from supabase_migrations.schema_migrations (version 20261216030327, name move_mfa_policy_helper_to_private).
-- md5 of the recorded statements: 19c1855d375715a7a8536ae98b4011be
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- current_user_has_verified_mfa() exists only for row level security policies (52, all
-- scoped to authenticated). Supabase's guidance is to keep SECURITY DEFINER policy helpers
-- out of the API schema. Policies reference the function by OID, so they follow the move;
-- authenticated keeps EXECUTE and already has USAGE on private. Nothing calls it by name.
-- The /rest/v1/rpc/current_user_has_verified_mfa endpoint goes away.
alter function public.current_user_has_verified_mfa() set schema private;

comment on function private.current_user_has_verified_mfa() is
  'RLS helper: true when the signed-in user has a verified MFA factor. Moved from public on 16 Dec 2026 so it is not callable through the API. Use private.current_user_has_verified_mfa() in new policies.';
