-- The two catalogue tables take the nine listed providers and no other.
-- (Platform audit of 30/12/2026: DB-9.)
--
-- provider_tests and provider_test_mapping each had their own list of allowed
-- ids. Both still held 'thriva', which is not a provider here, and the first
-- held 'tuli-health'. They now use is_listed_provider(), the one list that
-- test_category_decisions and provider_section_category_map already use.
--
-- LIVE DATA, 31/12/2026: no row of either table has an unlisted provider, so no
-- row changes. A database that does hold one keeps it: the new rule then applies
-- to new and changed rows only, and the older list stays beside it.
--
-- Undo:
--   alter table public.provider_tests drop constraint provider_tests_listed_provider;
--   alter table public.provider_tests add constraint provider_tests_valid_provider_id
--     check (provider_id = any (array['medichecks','thriva','randox','london-medical-laboratory','lola-health',
--       'goodbody-clinic','tuli-health','london-health-company','medical-diagnosis','clinilabs','sports-blood-tests']));
--   alter table public.provider_test_mapping drop constraint provider_test_mapping_listed_provider;
--   alter table public.provider_test_mapping add constraint provider_test_mapping_valid_provider_id
--     check (provider_id = any (array['medichecks','thriva','randox','london-medical-laboratory','lola-health',
--       'goodbody-clinic','clinilabs','sports-blood-tests','london-health-company','medical-diagnosis']));

do $$
declare
  v_table text;
  v_unlisted bigint;
begin
  foreach v_table in array array['provider_tests', 'provider_test_mapping'] loop
    execute format('alter table public.%I drop constraint if exists %I', v_table, v_table || '_listed_provider');
    execute format('alter table public.%I add constraint %I check (public.is_listed_provider(provider_id)) not valid',
      v_table, v_table || '_listed_provider');
    execute format('select count(*) from public.%I where not public.is_listed_provider(provider_id)', v_table)
      into v_unlisted;
    if v_unlisted = 0 then
      execute format('alter table public.%I validate constraint %I', v_table, v_table || '_listed_provider');
      execute format('alter table public.%I drop constraint if exists %I', v_table, v_table || '_valid_provider_id');
    else
      raise notice '% rows of % have an unlisted provider. The rule covers new and changed rows only.', v_unlisted, v_table;
    end if;
  end loop;
end $$;
