-- Crux Control fixes 2, 14/12/2026. PARITY FILE: the site owner applied every
-- statement below directly to production after the first parity file
-- (20261214040000_crux_control_fixes.sql). This file records them so the
-- repository matches the live database. It was not executed from here.
--
-- Every statement is safe to run again. No secret value appears in this file.

-- a. Lola left Shopify: remove its feed from the prefetch list.
--    Function text as in docs/lola-prefetch-removal-review.sql, which matches
--    the live definition read on 16/12/2026 (eight feed pages, no Lola).
CREATE OR REPLACE FUNCTION public.mhc_prefetch_shopify_feeds()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_url text;
  v_id bigint;
  v_count integer := 0;
begin
  foreach v_url in array array[
    'https://www.clinilabs.co.uk/products.json?limit=250&page=1',
    'https://www.medichecks.com/products.json?limit=250&page=1',
    'https://www.medichecks.com/products.json?limit=250&page=2',
    'https://www.medichecks.com/products.json?limit=250&page=3',
    'https://goodbodyclinic.com/products.json?limit=250&page=1',
    'https://goodbodyclinic.com/products.json?limit=250&page=2',
    'https://londonhealthcompany.co.uk/products.json?limit=250&page=1',
    'https://londonhealthcompany.co.uk/products.json?limit=250&page=2'
  ]
  loop
    v_id := net.http_get(
      url := v_url,
      headers := jsonb_build_object(
        'User-Agent', 'myhealthcheckup-comparison-bot/1.0 (+https://myhealthcheckup.co.uk)',
        'Accept', 'application/json'
      ),
      timeout_milliseconds := 60000
    );
    insert into public.mhc_feed_requests (feed_url, request_id, requested_at)
    values (v_url, v_id, now())
    on conflict (feed_url) do update
      set request_id = excluded.request_id, requested_at = excluded.requested_at;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

delete from public.mhc_feed_requests where feed_url = 'https://lolahealth.com/products.json?limit=250&page=1';

-- b. Cron failure alerts for every pg_cron job.
create table if not exists private.cron_failure_alert_state (id boolean primary key default true check (id), last_runid bigint not null default 0, updated_at timestamptz not null default now());
alter table private.cron_failure_alert_state enable row level security;
create table if not exists private.cron_failure_alert_log (jobname text primary key, last_alerted_at timestamptz not null, failures_since_alert integer not null default 0);
alter table private.cron_failure_alert_log enable row level security;

--    Function text copied from the live database with pg_get_functiondef on
--    16/12/2026. It emails one cron_failure per failing job at most every six
--    hours through security-alert-notify.
CREATE OR REPLACE FUNCTION private.alert_failed_cron_runs()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

revoke all on function private.alert_failed_cron_runs() from public;

--    Scheduled once: skipped when the job already exists.
do $$
begin
  if not exists (select 1 from cron.job where jobname = 'alert-failed-cron-runs') then
    perform cron.schedule('alert-failed-cron-runs', '*/10 * * * *', 'select private.alert_failed_cron_runs()');
  end if;
end
$$;

-- c. Key register (data, recorded as a note only, nothing to run):
--    in public.encryption_keys, mhc-pii-2026-01 is retired and
--    mhc-pii-2026-12 is active. The active key is the Vault secret
--    "encryption_key". No key value is stored in that table or in this file.
