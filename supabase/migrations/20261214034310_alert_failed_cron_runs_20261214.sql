-- Restored verbatim from supabase_migrations.schema_migrations (version 20261214034310, name alert_failed_cron_runs_20261214).
-- md5 of the recorded statements: 482a1134ea2def18bf05895912193363
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- Email cron_failure alerts for every pg_cron job, not only the four that write cron_run_log.
-- Delivery follows Alert routing: only recipients whose alert_types include cron_failure receive them.

create table if not exists private.cron_failure_alert_state (
  id boolean primary key default true check (id),
  last_runid bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table private.cron_failure_alert_state enable row level security;

create table if not exists private.cron_failure_alert_log (
  jobname text primary key,
  last_alerted_at timestamptz not null,
  failures_since_alert integer not null default 0
);
alter table private.cron_failure_alert_log enable row level security;

create or replace function private.alert_failed_cron_runs()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last bigint;
  v_max bigint;
  v_sent integer := 0;
  r record;
begin
  -- First run starts from the newest run, so old failures are not replayed.
  insert into private.cron_failure_alert_state (id, last_runid)
  values (true, coalesce((select max(runid) from cron.job_run_details), 0))
  on conflict (id) do nothing;

  select last_runid into v_last from private.cron_failure_alert_state where id;
  select coalesce(max(runid), v_last) into v_max from cron.job_run_details where runid > v_last;

  for r in
    select j.jobname::text as jobname,
           count(*) as failures,
           min(d.start_time) as first_at,
           max(coalesce(d.end_time, d.start_time)) as last_at,
           (array_agg(d.return_message order by d.start_time desc))[1] as last_error
      from cron.job_run_details d
      join cron.job j on j.jobid = d.jobid
     where d.runid > v_last and d.runid <= v_max
       and d.status = 'failed'
       and j.jobname <> 'alert-failed-cron-runs'
     group by j.jobname
  loop
    -- One email per job per six hours. Failures in between are counted and reported next time.
    if exists (select 1 from private.cron_failure_alert_log l
                where l.jobname = r.jobname and l.last_alerted_at > now() - interval '6 hours') then
      update private.cron_failure_alert_log
         set failures_since_alert = failures_since_alert + r.failures
       where jobname = r.jobname;
      continue;
    end if;

    perform public.call_edge_with_service_role(
      'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/security-alert-notify',
      jsonb_build_object(
        'alert_type', 'cron_failure',
        'subject', format('[MHC] Cron failure: %s', r.jobname),
        'job_name', r.jobname,
        'started_at', r.first_at,
        'finished_at', r.last_at,
        'error_message', left(coalesce(r.last_error, 'No error message recorded.'), 500),
        'details', jsonb_build_object(
          'failed_runs', r.failures + coalesce((select failures_since_alert from private.cron_failure_alert_log where jobname = r.jobname), 0),
          'source', 'cron.job_run_details',
          'next_alert_for_this_job', 'not before six hours from now'
        )
      )
    );

    insert into private.cron_failure_alert_log (jobname, last_alerted_at, failures_since_alert)
    values (r.jobname, now(), 0)
    on conflict (jobname) do update set last_alerted_at = excluded.last_alerted_at, failures_since_alert = 0;

    v_sent := v_sent + 1;
  end loop;

  update private.cron_failure_alert_state set last_runid = v_max, updated_at = now() where id;
  return v_sent;
end;
$$;

revoke all on function private.alert_failed_cron_runs() from public;

select cron.schedule('alert-failed-cron-runs', '*/10 * * * *', 'select private.alert_failed_cron_runs()');

-- Initialise the state now, so the first scheduled run only looks at new failures.
select private.alert_failed_cron_runs();
