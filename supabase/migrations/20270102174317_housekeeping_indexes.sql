-- One index that cost more than it gave, and three that were missing.
-- (Platform audit of 30/12/2026: DB-6, cc-operations-14, cc-security-22, CAT-20.)
--
-- Dropped: idx_provider_tests_last_validated_at. Every price sync sets
-- last_validated_at on every row it sees. While the column is indexed, Postgres
-- cannot update a row in place and writes to every index of the table. On
-- 31/12/2026: 541,729 updates, 118,930 of them in place (22%), and 15 scans of
-- this index, the last on 14/12/2026. The syncs sort by the column after they
-- filter by provider: EXPLAIN on production used idx_provider_tests_provider_id
-- and sorted 78 rows. The other readers (list_stale_tests, catalogue coverage,
-- reconcile_delisted_provider_tests) read a table of 953 rows.
--
-- Added on provider_image_audit (8,282 rows, only a primary key):
--   (checked_at desc)  the newest check, and the retention rule
--   (run_id)           the rows of one check
-- Added on security_scan_snapshots: (scanned_at desc) where has_diff. SOC watch
-- lists the changes: 18 of 12,156 rows, for which it read 748 rows and took 224 ms.
--
-- LIVE DATA: no row changes. The tables are small, so the builds take well
-- under a second.
--
-- Undo:
--   create index if not exists idx_provider_tests_last_validated_at
--     on public.provider_tests (last_validated_at desc nulls last);
--   drop index if exists public.provider_image_audit_checked_at_idx,
--     public.provider_image_audit_run_id_idx, public.security_scan_snapshots_changes_idx;

drop index if exists public.idx_provider_tests_last_validated_at;
create index if not exists provider_image_audit_checked_at_idx
  on public.provider_image_audit (checked_at desc);
create index if not exists provider_image_audit_run_id_idx
  on public.provider_image_audit (run_id);
create index if not exists security_scan_snapshots_changes_idx
  on public.security_scan_snapshots (scanned_at desc) where has_diff;
