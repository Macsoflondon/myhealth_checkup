-- PARITY FILE: applied directly to production on the date in the version number.
-- This file records it so the repository matches the live database. It was not executed from here.
-- Count checks inside it reflect production at the time it ran.
-- Keep edge function invocation logs for 30 days once the logging wrapper is live.
select cron.schedule(
  'cleanup-edge-function-logs-weekly',
  '55 3 * * 0',
  $job$select public.run_logged_cleanup('cleanup_edge_function_logs', 'DELETE FROM public.edge_function_logs WHERE created_at < now() - interval ''30 days''')$job$
);
create index if not exists edge_function_logs_created_at_idx on public.edge_function_logs (created_at desc);
create index if not exists edge_function_logs_fn_created_idx on public.edge_function_logs (function_name, created_at desc);
