-- Restored from supabase_migrations.schema_migrations (version 20261214040624, name drop_stale_backup_tables).
-- md5 of the recorded statements: 6f54a354764122216382ceb7c5643a78
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.
--
-- Replay adaptation (2026-12-16): provider_test_image_backup_20261025 and
-- storage_cleanup_log_20261128 were created in production outside any migration, so a
-- database built from this repository never has them and a plain DROP TABLE fails
-- there. Those two drops now use IF EXISTS. The third table is created by
-- 20261127204005 and is dropped as recorded. Production ran the original statements.

-- Dated one-off copies and logs. No views, functions, cron jobs or foreign keys use them.
drop table if exists public.provider_test_image_backup_20261025;
drop table public.provider_tests_junk_backup_20261127;
drop table if exists public.storage_cleanup_log_20261128;
