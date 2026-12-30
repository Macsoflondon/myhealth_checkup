-- The Scheduled jobs screen reads eight days of job runs, not the whole table.
--
-- admin_cron_overview() joined cron.job to cron.job_run_details on start_time.
-- The table's only index is its primary key (runid), so every call read all of
-- it (92,736 rows on 30/12/2026) and then sorted eight days of runs three
-- times to find each job's latest status, duration and error. The sort did
-- not fit in memory and went to disk. One call took 2.7 seconds on the live
-- database, and 7.6 seconds was recorded, against an 8 second limit for a
-- signed-in admin.
--
-- Now it finds the newest run that started more than eight days ago by
-- walking the primary key backwards, reads only the runs after it, and takes
-- each job's latest run, latest finished run and latest failed run by runid
-- (runid rises with the start time). No sort. Measured on the live database
-- on 30/12/2026: 0.93 seconds, and both versions returned the same 49 rows.
--
-- The columns, their order and their types are unchanged, and so are the
-- admin and two-step sign-in checks. To go back, run the definition in
-- 20261214032325_crux_control_fixes_20261214.sql again.

create or replace function public.admin_cron_overview()
 returns table(jobname text, schedule text, active boolean, runs_24h bigint, failures_24h bigint, last_status text, last_run_at timestamp with time zone, last_duration_ms numeric, avg_duration_ms_24h numeric, last_error text)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_since constant timestamptz := now() - interval '8 days';
  v_day constant timestamptz := now() - interval '24 hours';
  v_from bigint;
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;

  -- The newest run that began before the window. Everything after it by
  -- runid is read through the primary key.
  select coalesce((select y.runid from cron.job_run_details y
                   where y.start_time <= v_since
                   order by y.runid desc limit 1), 0)
    into v_from;

  return query
  with recent as (
    select d.jobid,
      count(*) filter (where d.start_time > v_day) as runs_24h,
      count(*) filter (where d.start_time > v_day and d.status = 'failed') as failures_24h,
      max(d.start_time) as last_run_at,
      max(d.runid) as last_runid,
      max(d.runid) filter (where d.end_time is not null) as last_finished_runid,
      max(d.runid) filter (where d.status = 'failed') as last_failed_runid,
      round(avg(extract(epoch from (d.end_time - d.start_time)) * 1000)
        filter (where d.start_time > v_day and d.end_time is not null)::numeric, 0) as avg_ms
    from cron.job_run_details d
    where d.runid > v_from and d.start_time > v_since
    group by d.jobid
  )
  select
    j.jobname::text,
    j.schedule::text,
    j.active,
    coalesce(r.runs_24h, 0),
    coalesce(r.failures_24h, 0),
    l.status::text,
    r.last_run_at,
    round((extract(epoch from (f.end_time - f.start_time)) * 1000)::numeric, 0),
    r.avg_ms,
    left(e.return_message, 300)
  from cron.job j
  left join recent r on r.jobid = j.jobid
  left join cron.job_run_details l on l.runid = r.last_runid
  left join cron.job_run_details f on f.runid = r.last_finished_runid
  left join cron.job_run_details e on e.runid = r.last_failed_runid
  order by j.jobname;
end;
$function$;
