-- PARITY FILE: applied directly to production on the date in the version number.
-- This file records it so the repository matches the live database. It was not executed from here.
-- Count checks inside it reflect production at the time it ran.
-- Step 4 scanned cron.job_run_details once per job (48 full scans, about 1.1 s per run).
-- One pass over the last 26 hours returns the same rows in about 40 ms.
do $$
declare
  v_def text := pg_get_functiondef('public.system_health_check()'::regprocedure);
  v_old text := $o$  from cron.job j
  join lateral (
    select status, start_time, return_message from cron.job_run_details
    where jobid = j.jobid order by start_time desc limit 1
  ) d on true
  where j.active and j.jobname is not null
    and d.start_time > v_now - interval '26 hours'
    and d.status in ('succeeded', 'failed');$o$;
  v_new text := $n$  from (
    select distinct on (x.jobid) x.jobid, x.status, x.start_time, x.return_message
    from cron.job_run_details x
    where x.start_time > v_now - interval '26 hours'
    order by x.jobid, x.start_time desc
  ) d
  join cron.job j on j.jobid = d.jobid
  where j.active and j.jobname is not null
    and d.status in ('succeeded', 'failed');$n$;
begin
  if position(v_old in v_def) = 0 then
    raise exception 'system_health_check step 4 not found; function changed since inspection';
  end if;
  execute replace(v_def, v_old, v_new);
end $$;
