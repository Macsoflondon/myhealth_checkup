-- Restored verbatim from supabase_migrations.schema_migrations (version 20261214034635, name system_health_check_single_pass_cron_lookup).
-- md5 of the recorded statements: ca4ade68a073dcfc1f680a1f5dc3beb8
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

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
