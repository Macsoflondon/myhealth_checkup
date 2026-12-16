-- Restored verbatim from supabase_migrations.schema_migrations (version 20261216033103, name drop_soc_incident_insert_trigger_20261216).
-- md5 of the recorded statements: 264c60ea59a210f03d129b5b387bc57b
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- soc-cluster now emails soc_incident_opened itself when it creates a critical or high incident.
-- The insert trigger sent the same alert a second time, so remove it and its function.
drop trigger if exists soc_incidents_notify on public.soc_incidents;
drop function if exists public.notify_soc_incident_created();
