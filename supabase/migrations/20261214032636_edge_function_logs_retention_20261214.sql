-- Restored verbatim from supabase_migrations.schema_migrations (version 20261214032636, name edge_function_logs_retention_20261214).
-- md5 of the recorded statements: 446862e1b9335a460b4908a1cf47fac1
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- Keep edge function invocation logs for 30 days once the logging wrapper is live.
select cron.schedule(
  'cleanup-edge-function-logs-weekly',
  '55 3 * * 0',
  $job$select public.run_logged_cleanup('cleanup_edge_function_logs', 'DELETE FROM public.edge_function_logs WHERE created_at < now() - interval ''30 days''')$job$
);
create index if not exists edge_function_logs_created_at_idx on public.edge_function_logs (created_at desc);
create index if not exists edge_function_logs_fn_created_idx on public.edge_function_logs (function_name, created_at desc);
