-- Restored verbatim from supabase_migrations.schema_migrations (version 20261214034458, name drop_duplicate_edge_function_logs_index).
-- md5 of the recorded statements: 6f9c69d6f7e14261f1a89ee77de96b9c
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- Identical to idx_edge_function_logs_created_at, which carries the traffic.
drop index if exists public.edge_function_logs_created_at_idx;
