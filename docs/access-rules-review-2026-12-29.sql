-- Approved by the owner on 29/12/2026 as migration 20261229092700.
-- Final file: supabase/migrations/20261229092700_protect_account_access_and_sharing_history.sql.
-- GitHub integration applies it after the commit reaches GitHub; live verification is separate.
-- Tested on a throwaway local database: scripts/sql-tests/run-account-access.sh.
--
-- 1. A suspended account can no longer edit its profile.
-- 2. A suspended account can no longer read its organisation.
-- 3. Sharing history: signed-in users can create a grant and revoke it once. The database sets the
--    dates and the access count. Only the server key can record access or mark a grant expired.
-- 4. Export jobs: signed-in users can no longer edit them. fhir-export writes them with the server key.
--
-- Needs the fhir-export version of 29/12/2026 or later. No biomarker key, no existing row changed.
-- A NULL account_status counts as active, as in private.has_role().
-- Rollback is at the bottom.

begin;

drop policy if exists "Users can update their own profile" on public.user_profiles;
create policy "Users can update their own profile" on public.user_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(account_status, 'active') = 'active')
  with check ((select auth.uid()) = user_id and coalesce(account_status, 'active') = 'active');

create or replace function private.is_org_member(_org_id uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  SELECT EXISTS (
    SELECT 1 FROM public.organisation_members m
    WHERE m.organisation_id = _org_id AND m.user_id = auth.uid() AND m.is_active
  )
  -- A suspended or deleted account keeps no membership.
  AND NOT EXISTS (
    SELECT 1 FROM public.user_profiles p
    WHERE p.user_id = auth.uid() AND p.account_status <> 'active'
  )
$function$;

-- Runs as the caller, so current_user is the API role. The server key is not limited.
create or replace function public.protect_sharing_history()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
declare
  v_revocation constant text[] := array['status', 'revoked_at', 'revoked_reason', 'updated_at'];
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'active';
    new.granted_at := now();
    new.created_at := now();
    new.updated_at := now();
    new.revoked_at := null;
    new.revoked_reason := null;
    new.last_accessed_at := null;
    new.access_count := 0;
    return new;
  end if;
  if old.status <> 'active' or new.status <> 'revoked'
     or (to_jsonb(new) - v_revocation) is distinct from (to_jsonb(old) - v_revocation) then
    raise exception 'A sharing grant can only be revoked, once' using errcode = '42501';
  end if;
  new.revoked_at := now();
  return new;
end;
$function$;

revoke execute on function public.protect_sharing_history() from public, anon, authenticated;

drop trigger if exists protect_sharing_history on public.data_sharing_grants;
create trigger protect_sharing_history
  before insert or update on public.data_sharing_grants
  for each row execute function public.protect_sharing_history();

-- Row rules do not cover TRUNCATE, and no page deletes a grant.
revoke delete, truncate on public.data_sharing_grants from authenticated;

drop policy if exists fhir_jobs_own_update on public.fhir_export_jobs;
revoke update, delete on public.fhir_export_jobs from authenticated;

commit;

-- Rollback -------------------------------------------------------------------
-- begin;
-- drop policy "Users can update their own profile" on public.user_profiles;
-- create policy "Users can update their own profile" on public.user_profiles for update to authenticated
--   using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- -- In private.is_org_member(), re-run the function above without the "suspended or deleted" block.
-- drop trigger protect_sharing_history on public.data_sharing_grants;
-- drop function public.protect_sharing_history();
-- grant delete, truncate on public.data_sharing_grants to authenticated;
-- grant update, delete on public.fhir_export_jobs to authenticated;
-- create policy fhir_jobs_own_update on public.fhir_export_jobs for update to authenticated
--   using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- commit;
