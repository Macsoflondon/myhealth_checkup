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