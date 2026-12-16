-- PARITY FILE: applied directly to production on the date in the version number.
-- This file records it so the repository matches the live database. It was not executed from here.
-- Count checks inside it reflect production at the time it ran.
-- current_user_has_verified_mfa() exists only for row level security policies (52, all
-- scoped to authenticated). Supabase's guidance is to keep SECURITY DEFINER policy helpers
-- out of the API schema. Policies reference the function by OID, so they follow the move;
-- authenticated keeps EXECUTE and already has USAGE on private. Nothing calls it by name.
-- The /rest/v1/rpc/current_user_has_verified_mfa endpoint goes away.
alter function public.current_user_has_verified_mfa() set schema private;

comment on function private.current_user_has_verified_mfa() is
  'RLS helper: true when the signed-in user has a verified MFA factor. Moved from public on 16 Dec 2026 so it is not callable through the API. Use private.current_user_has_verified_mfa() in new policies.';
