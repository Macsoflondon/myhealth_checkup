-- A changed biomarker list or number leaves a record (LEAD-15).
--
-- WHY
--   A price sync now puts the provider's own list in the place of a stored one
--   that names other biomarkers, and takes out entries that are not biomarkers.
--   Lists that people corrected by hand are among them, so what was there before
--   has to stay readable.
--
-- WHAT
--   1. A trigger writes the old and the new list and number of a test to
--      product_change_log as "biomarkers_changed", whoever changes them.
--   2. Goodbody Clinic "Guardant Reveal" loses its number of biomarkers. It held
--      3, the number of cancers the test is for. The provider's page gives no
--      number of biomarkers (read on 31/12/2026), so no sync can correct it.
--
-- LIVE DATA
--   One row changes when this runs (Guardant Reveal, 3 to empty), with one log
--   row. The first day of syncs after it changes about 40 lists or numbers.
--
-- UNDO
--   drop trigger if exists provider_tests_log_biomarker_change on public.provider_tests;
--   drop function if exists public.log_test_biomarker_change();
--   To put a list back, take old_value from product_change_log.

create or replace function public.log_test_biomarker_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.product_change_log
    (provider_test_id, provider_id, change_type, old_value, new_value, changed_by)
  values (new.id::text, new.provider_id, 'biomarkers_changed',
    jsonb_build_object('biomarkers_list', old.biomarkers_list, 'biomarker_count', old.biomarker_count),
    jsonb_build_object('biomarkers_list', new.biomarkers_list, 'biomarker_count', new.biomarker_count,
      'url', new.url),
    -- A signed-in admin, or else a price sync or a scheduled job.
    coalesce(auth.uid()::text, 'automatic'));
  return null;
end;
$$;
revoke all on function public.log_test_biomarker_change() from public, anon, authenticated;

drop trigger if exists provider_tests_log_biomarker_change on public.provider_tests;
create trigger provider_tests_log_biomarker_change
  after update of biomarkers_list, biomarker_count on public.provider_tests
  for each row when (
    old.biomarkers_list is distinct from new.biomarkers_list
    or old.biomarker_count is distinct from new.biomarker_count
  )
  execute function public.log_test_biomarker_change();

update public.provider_tests
  set biomarker_count = null
  where provider_id = 'goodbody-clinic'
    and url ~ '/products/guardant-reveal-cancer-test/?$'
    and biomarker_count = 3
    and coalesce(jsonb_typeof(biomarkers_list), 'null') <> 'array';
