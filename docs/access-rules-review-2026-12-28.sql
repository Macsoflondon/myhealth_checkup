-- APPLIED 28/12/2026 as migration 20261228092720, with the owner's one-off approval, for the security
-- scan's access findings. Kept as the review record; do not run again.
-- Tested on a throwaway local database: scripts/sql-tests/run-access-rules.sh.
--
-- Part 1. Suspended admins (6 findings)
--   private.has_role() returns false when user_profiles.account_status is anything but 'active'.
--   Every admin policy, and every database function in the findings, calls it, so one change covers them.
--   Edge functions that check roles with the server key (admin-recovery, scraper-health-check,
--   scrape-popular-tests) make their own account_status check in _shared/admin-access.ts.
--   Today a user can edit their own account_status, or delete their profile row, which would undo a
--   suspension. A trigger stops signed-in users doing either; the server key and SQL editor still can.
--   A user with no profile row, or a NULL status, keeps their role. Live check 28/12/2026: both admins are 'active'.
--
-- Part 2. Retired catalogue rows (5 findings)
--   Public reads show only what the site shows. Admins with two-step sign-in still read everything.
--   Live rows hidden from the public: 191 inactive provider tests, 269 category links, 842 biomarker links,
--   578 duplicate biomarker entries, 0 provider offers. Public views and pages already filter these out,
--   and the server functions and scrapers use the service key, which these rules do not limit.
--
-- Not covered: product photos of retired tests stay readable by direct link, because the image bucket is
-- public. Making it private would break every product photo on the site.
--
-- After applying, check: the home page, /compare, /tests/thyroid and /biomarker-database still list tests,
-- and Crux Control opens for an admin with two-step sign-in. As a signed-out visitor these return 0 rows:
--   /rest/v1/provider_tests?is_active=eq.false&select=id
--   /rest/v1/biomarker_hub?status=neq.active&select=id
--
-- Rollback is at the bottom.

begin;

-- Part 1 ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _has boolean;
  _aal text;
BEGIN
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

-- Runs as the caller, so current_user is the API role. Account deletion
-- cascades run as the table owner and are not affected.
create or replace function public.protect_account_status()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'DELETE' then
      if old.account_status <> 'active' then
        raise exception 'This account is not active' using errcode = '42501';
      end if;
    elsif new.account_status is distinct from old.account_status
       or new.user_id is distinct from old.user_id then
      raise exception 'Account status cannot be changed here' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

revoke execute on function public.protect_account_status() from public, anon, authenticated;

drop trigger if exists protect_account_status on public.user_profiles;
create trigger protect_account_status
  before update or delete on public.user_profiles
  for each row execute function public.protect_account_status();

-- Part 2 ---------------------------------------------------------------------

drop policy if exists "Provider tests are viewable by everyone" on public.provider_tests;
create policy "Active provider tests are publicly readable" on public.provider_tests
  for select using (is_active);
create policy "Admins read all provider tests" on public.provider_tests
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

-- biomarker_hub and provider_test_biomarkers sit under the biomarker lock. Unlock with the key
-- held in Vault (it never leaves the database), then lock again before commit, as migration
-- 20261216033119 does. The owner approved using the key for this change only on 28 Dec 2026.
do $$
declare
  k text;
begin
  select decrypted_secret into k
  from vault.decrypted_secrets
  where name = 'biomarker_lock_key'
  limit 1;
  if k is null or k = '' then
    raise exception 'Biomarker unlock key not found in Vault. Nothing was changed.';
  end if;
  perform set_config('app.biomarker_unlock', k, true);
end $$;

drop policy if exists "Public Read Access Hub" on public.biomarker_hub;
create policy "Active biomarkers are publicly readable" on public.biomarker_hub
  for select using (status = 'active');
create policy "Admins read all biomarkers" on public.biomarker_hub
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

drop policy if exists provider_test_biomarkers_public_read on public.provider_test_biomarkers;
create policy "Biomarker links of active tests are publicly readable" on public.provider_test_biomarkers
  for select using (
    provider_test_id in (select t.id from public.provider_tests t where t.is_active));
create policy "Admins read all biomarker links" on public.provider_test_biomarkers
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

select set_config('app.biomarker_unlock', '', true);

drop policy if exists "Mappings are publicly readable" on public.category_test_mapping;
create policy "Category links of active tests are publicly readable" on public.category_test_mapping
  for select using (
    provider_test_id in (select t.id from public.provider_tests t where t.is_active));
create policy "Admins read all category links" on public.category_test_mapping
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

drop policy if exists "Provider tests are viewable by everyone" on public.provider_test_mapping;
create policy "Offers of active tests are publicly readable" on public.provider_test_mapping
  for select using (
    availability_status = 'available'
    and test_master_id in (select m.id from public.tests_master m where m.is_active));
create policy "Admins read all offers" on public.provider_test_mapping
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

commit;

-- Rollback -------------------------------------------------------------------
-- Needs the same unlock step around the biomarker_hub and provider_test_biomarkers lines, and the
-- owner's approval to use the key again.
-- begin;
-- drop trigger if exists protect_account_status on public.user_profiles;
-- drop function if exists public.protect_account_status();
-- -- In private.has_role(), re-run the function above without the "suspended or deleted" block.
-- drop policy "Active provider tests are publicly readable" on public.provider_tests;
-- drop policy "Admins read all provider tests" on public.provider_tests;
-- create policy "Provider tests are viewable by everyone" on public.provider_tests for select using (true);
-- drop policy "Active biomarkers are publicly readable" on public.biomarker_hub;
-- drop policy "Admins read all biomarkers" on public.biomarker_hub;
-- create policy "Public Read Access Hub" on public.biomarker_hub for select using (true);
-- drop policy "Biomarker links of active tests are publicly readable" on public.provider_test_biomarkers;
-- drop policy "Admins read all biomarker links" on public.provider_test_biomarkers;
-- create policy provider_test_biomarkers_public_read on public.provider_test_biomarkers for select using (true);
-- drop policy "Category links of active tests are publicly readable" on public.category_test_mapping;
-- drop policy "Admins read all category links" on public.category_test_mapping;
-- create policy "Mappings are publicly readable" on public.category_test_mapping for select using (true);
-- drop policy "Offers of active tests are publicly readable" on public.provider_test_mapping;
-- drop policy "Admins read all offers" on public.provider_test_mapping;
-- create policy "Provider tests are viewable by everyone" on public.provider_test_mapping
--   for select using (availability_status = 'available');
-- commit;
