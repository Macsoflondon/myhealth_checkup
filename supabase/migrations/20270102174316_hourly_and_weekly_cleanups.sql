-- Two clean-ups that left rows behind.
-- (Request from the growth package, and the smaller points under DB-14.)
--
-- 1. cleanup-rate-limits-hourly also clears affiliate_click_rate_limits, the
--    hashed addresses that count clicks and quiz events in ten-minute windows.
--    They were cleared only when the next click was counted, so the last row
--    stayed until then. The rule for api_rate_limits is unchanged, and now
--    lives once, in cleanup_old_rate_limits(), instead of in the function and
--    in the job. The function returns how many rows it deleted.
-- 2. cleanup-cron-run-details-weekly judged a run by its end, so a run that
--    never ended stayed for good. It now falls back on the start.
--
-- LIVE DATA, 31/12/2026: one row of affiliate_click_rate_limits is over an hour
-- old (30/12/2026 18:30 UTC) and goes on the first run. No run in
-- cron.job_run_details lacks an end, so that job deletes what it did before.
--
-- Undo: drop the function, put it back with its job command from
--   20261212063143_rate_limit_cleanup_keeps_daily_windows.sql, and schedule the
--   weekly job with its command from 20261214032325_crux_control_fixes_20261214.sql.

drop function if exists public.cleanup_old_rate_limits();
create function public.cleanup_old_rate_limits()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_api integer;
  v_clicks integer;
begin
  delete from public.api_rate_limits
  where (endpoint not like '%-daily' and window_start < now() - interval '1 hour')
     or (endpoint like '%-daily' and window_start < now() - interval '25 hours');
  get diagnostics v_api = row_count;
  delete from public.affiliate_click_rate_limits
  where window_start < now() - interval '1 hour';
  get diagnostics v_clicks = row_count;
  return v_api + v_clicks;
end;
$function$;
revoke all on function public.cleanup_old_rate_limits() from public, anon, authenticated;
grant execute on function public.cleanup_old_rate_limits() to service_role;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'db_admin_role') then
    grant execute on function public.cleanup_old_rate_limits() to db_admin_role;
  end if;
end $$;

do $$
begin
  if to_regclass('cron.job') is null then return; end if;
  perform cron.schedule('cleanup-rate-limits-hourly', '5 * * * *',
    $job$select public.run_logged_cleanup('cleanup_old_rate_limits', 'select generate_series(1, public.cleanup_old_rate_limits())')$job$);
  perform cron.schedule('cleanup-cron-run-details-weekly', '45 3 * * 0',
    $job$select public.run_logged_cleanup('cleanup_cron_run_details', 'delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval ''30 days''')$job$);
end $$;
