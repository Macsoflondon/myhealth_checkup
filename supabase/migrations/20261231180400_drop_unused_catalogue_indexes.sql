-- Indexes on the catalogue that repeat another one or that nothing reads.
--
-- WHY (CAT-20)
--   Two unique indexes hold the same rule:
--     provider_test_mapping_test_master_id_provider_id_key (test_master_id, provider_id),
--       which belongs to the table's UNIQUE constraint (114,201 scans on 30/12/2026)
--     uq_provider_test_mapping_provider_master (provider_id, test_master_id), 1,776 scans
--   Every promotion run writes both. ON CONFLICT (provider_id, test_master_id)
--   matches the constraint whatever the order of the columns, and a search by
--   provider has idx_provider_test_mapping_provider.
--
--   provider_tests holds 953 rows, is updated about 540,000 times and carries 18
--   indexes. Scans since the statistics began, read on 30/12/2026:
--     idx_provider_tests_goals        0
--     idx_provider_tests_total_cost   2
--     idx_provider_tests_goodbody     5  (idx_provider_tests_provider_id covers it)
--     idx_provider_tests_is_addon    10
--     idx_provider_tests_data_status 33
--   Beside them, idx_provider_tests_provider_id had 451,403. A table of 953 rows
--   is read whole as fast. idx_provider_tests_last_validated_at (15 scans) and the
--   indexes provider_image_audit lacks belong to the housekeeping migrations.
--
-- LIVE DATA
--   No row changes. The unique index is dropped only while the constraint is there.
--
-- ROLLBACK
--   create unique index if not exists uq_provider_test_mapping_provider_master
--     on public.provider_test_mapping (provider_id, test_master_id);
--   create index if not exists idx_provider_tests_goals on public.provider_tests using gin (goals);
--   create index if not exists idx_provider_tests_total_cost on public.provider_tests (total_expected_cost);
--   create index if not exists idx_provider_tests_goodbody on public.provider_tests (provider_id) where provider_id = 'goodbody-clinic';
--   create index if not exists idx_provider_tests_is_addon on public.provider_tests (is_addon) where is_addon = true;
--   create index if not exists idx_provider_tests_data_status on public.provider_tests (data_status);

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = to_regclass('public.provider_test_mapping')
      and conname = 'provider_test_mapping_test_master_id_provider_id_key' and contype = 'u'
  ) then
    drop index if exists public.uq_provider_test_mapping_provider_master;
  end if;
end $$;

drop index if exists public.idx_provider_tests_goals;
drop index if exists public.idx_provider_tests_total_cost;
drop index if exists public.idx_provider_tests_goodbody;
drop index if exists public.idx_provider_tests_is_addon;
drop index if exists public.idx_provider_tests_data_status;
