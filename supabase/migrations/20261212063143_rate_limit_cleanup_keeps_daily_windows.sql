create or replace function public.cleanup_old_rate_limits()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.api_rate_limits
  where (endpoint not like '%-daily' and window_start < now() - interval '1 hour')
     or (endpoint like '%-daily' and window_start < now() - interval '25 hours');
end;
$$;

select cron.alter_job(
  job_id := (select jobid from cron.job where jobname = 'cleanup-rate-limits-hourly'),
  command := $cmd$ select public.run_logged_cleanup('cleanup_old_rate_limits', 'DELETE FROM public.api_rate_limits WHERE (endpoint NOT LIKE ''%-daily'' AND window_start < NOW() - INTERVAL ''1 hour'') OR (endpoint LIKE ''%-daily'' AND window_start < NOW() - INTERVAL ''25 hours'')'); $cmd$
);
