-- One unique index on provider_test_mapping's pair of master and provider.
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
-- LIVE DATA
--   No row changes. The index is dropped only while the constraint is there.
--
-- ROLLBACK
--   create unique index if not exists uq_provider_test_mapping_provider_master
--     on public.provider_test_mapping (provider_id, test_master_id);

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
