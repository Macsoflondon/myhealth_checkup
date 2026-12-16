-- Restored verbatim from supabase_migrations.schema_migrations (version 20261214034648, name index_security_scan_snapshots_and_scraper_alerts).
-- md5 of the recorded statements: a23a5330bf948414617443d56b1704ee
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- Latest-snapshot reads sorted all 10k rows (avg 520 ms over 10k calls).
create index if not exists security_scan_snapshots_scanned_at_idx
  on public.security_scan_snapshots (scanned_at desc);

-- Dashboard polls unacknowledged recent alerts (138k calls, all seq scans).
create index if not exists scraper_alerts_ack_created_idx
  on public.scraper_alerts (acknowledged, created_at desc);
