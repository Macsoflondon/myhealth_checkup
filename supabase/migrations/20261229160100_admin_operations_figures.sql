-- Server-side figures for Crux Control's operations and security tabs.
--
-- WHY
--   Several tabs added up rows in the browser. Supabase returns at most 1,000
--   rows to a browser and the tabs asked for fewer, so their totals were wrong
--   without saying so. On 29 December 2026 SOC watch showed 5 function
--   failures for the week and edge_function_logs held 303. Runtime
--   performance worked out its 7-day percentiles from 1,000 of 4,009 calls.
--   Platform health read neither the health checks nor the open incidents, so
--   it showed 100 while a high incident was open. Live metrics counted
--   api_rate_limits, which no signed-in user may read, so it always showed 0.
--
-- WHAT
--   Four read-only functions. Each checks the admin role and a two-step
--   sign-in, as admin_price_sync_status() does, and returns counts made in the
--   database:
--     admin_platform_health()        every health check, open incidents, open
--                                    alerts and the size of the catalogue
--     admin_function_stats(hours)    calls, failures and timings per function
--     admin_soc_summary(days)        what each security source recorded
--     admin_live_metrics()           the last hour
--
--   A failure is a row edge_function_logs marks "error" (a scheduled or server
--   call that was refused, or any crash) or any 5xx. A visitor or admin who is
--   refused with a 4xx got the right answer: that is counted as refused.
--
--   An index on the security scans still to review (18 of 12,000), for the
--   SOC summary and the Security diff tab, which both read them every few
--   minutes.
--
-- SPEED (main reads timed on live, 29 December 2026)
--   Platform health 0.2 s, function stats under 0.1 s, live metrics under
--   0.01 s. SOC summary about 1.2 s: 1.1 s of it counts pg_cron's own run
--   table (82,000 rows, 39 MB), which has no index on the start time and is
--   not ours to index. A weekly job keeps that table to about 30 days.
--
-- ROLLBACK
--   drop function public.admin_platform_health();
--   drop function public.admin_function_stats(integer);
--   drop function public.admin_soc_summary(integer);
--   drop function public.admin_live_metrics();
--   drop index public.security_scan_snapshots_to_review_idx;

create index if not exists security_scan_snapshots_to_review_idx
  on public.security_scan_snapshots (scanned_at desc)
  where has_diff and acknowledged_at is null;

create or replace function public.admin_platform_health()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_result jsonb;
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'measured_at', now(),
    'checks', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'check_id', c.check_id, 'label', c.label, 'status', c.status,
        'detail', c.detail, 'consecutive_failures', c.consecutive_failures,
        'failing_since', c.failing_since, 'last_checked_at', c.last_checked_at)
        order by c.check_id), '[]'::jsonb)
      from public.system_health_state c),
    'incidents', (
      select jsonb_build_object(
        'critical', count(*) filter (where i.severity = 'critical'),
        'high', count(*) filter (where i.severity = 'high'),
        'medium', count(*) filter (where i.severity = 'medium'),
        'low', count(*) filter (where i.severity not in ('critical', 'high', 'medium')))
      from public.soc_incidents i
      where i.status in ('open', 'acknowledged')),
    'open_alerts', (
      select count(*) from public.scraper_alerts a where not a.acknowledged),
    'catalogue', jsonb_build_object(
      'listed_tests', (select count(*) from public.provider_tests t where t.is_active),
      'providers', (select count(distinct t.provider_id) from public.provider_tests t where t.is_active),
      'master_tests', (select count(*) from public.tests_master m where m.is_active),
      'provider_links', (select count(*) from public.provider_test_mapping)),
    'price_syncs', (
      select jsonb_build_object(
        'runs', count(*),
        'failed', count(*) filter (where r.status = 'error'),
        'partial', count(*) filter (where r.status = 'partial'),
        'last_started_at', max(r.started_at))
      from public.scrape_runs r
      where r.started_at >= now() - interval '24 hours'
        and r.scraper_function like 'mhc-%')
  ) into v_result;
  return v_result;
end;
$function$;

create or replace function public.admin_function_stats(p_hours integer default 24)
returns table(
  function_name text, calls bigint, failures bigint, refused bigint,
  p50_ms integer, p95_ms integer, p99_ms integer,
  last_called_at timestamp with time zone,
  last_failure_at timestamp with time zone,
  last_failure text, last_failure_caller text
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  if p_hours is null or p_hours not between 1 and 720 then
    raise exception 'Hours must be between 1 and 720' using errcode = '22023';
  end if;

  return query
  with logged as (
    select l.function_name as fn, l.created_at, l.duration_ms,
      l.triggered_by, l.error_message, l.http_status,
      (l.status = 'error' or coalesce(l.http_status, 0) >= 500) as failed
    from public.edge_function_logs l
    where l.created_at >= now() - make_interval(hours => p_hours)
  )
  select
    c.fn,
    count(*),
    count(*) filter (where c.failed),
    count(*) filter (where not c.failed and c.http_status >= 400),
    percentile_disc(0.5) within group (order by c.duration_ms),
    percentile_disc(0.95) within group (order by c.duration_ms),
    percentile_disc(0.99) within group (order by c.duration_ms),
    max(c.created_at),
    max(c.created_at) filter (where c.failed),
    left((array_agg(coalesce(c.error_message, 'HTTP ' || c.http_status)
      order by c.created_at desc) filter (where c.failed))[1], 300),
    (array_agg(c.triggered_by order by c.created_at desc) filter (where c.failed))[1]
  from logged c
  group by c.fn
  order by 3 desc, 2 desc, 1;
end;
$function$;

create or replace function public.admin_soc_summary(p_days integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_since timestamptz;
  v_result jsonb;
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'Days must be between 1 and 30' using errcode = '22023';
  end if;
  v_since := now() - make_interval(days => p_days);

  select jsonb_build_object(
    'since', v_since,
    'generated_at', now(),
    'incidents', (
      select jsonb_build_object(
        'critical', count(*) filter (where i.severity = 'critical'),
        'high', count(*) filter (where i.severity = 'high'),
        'medium', count(*) filter (where i.severity = 'medium'),
        'low', count(*) filter (where i.severity not in ('critical', 'high', 'medium')),
        'acknowledged', count(*) filter (where i.status = 'acknowledged'))
      from public.soc_incidents i
      where i.status in ('open', 'acknowledged')),
    'functions', (
      select jsonb_build_object(
        'calls', count(*),
        'failures', count(*) filter (where l.status = 'error' or coalesce(l.http_status, 0) >= 500),
        'refused', count(*) filter (where l.status <> 'error' and l.http_status between 400 and 499),
        -- The log is cleaned weekly, so a 30-day view may hold fewer days.
        'kept_from', (select min(k.created_at) from public.edge_function_logs k))
      from public.edge_function_logs l
      where l.created_at >= v_since),
    'protected_calls', (
      select jsonb_build_object(
        'total', count(*),
        'denied', count(*) filter (where p.status = 'denied'))
      from public.protected_call_log p
      where p.created_at >= v_since),
    'cron', (
      select jsonb_build_object(
        'runs', count(*),
        'not_started', count(*) filter (where d.status = 'failed'),
        -- pg_cron only knows that the SQL ran. The health check holds whether
        -- the job did its work.
        'failing_now', (
          select count(*) from public.system_health_state h
          where h.check_id like 'cron:%' and h.status <> 'ok'))
      from cron.job_run_details d
      where d.start_time >= v_since),
    'csp_reports', (
      select count(*) from public.csp_reports r where r.received_at >= v_since),
    'scraper_alerts', (
      select jsonb_build_object(
        'raised', count(*) filter (where a.created_at >= v_since),
        'open', count(*) filter (where not a.acknowledged))
      from public.scraper_alerts a),
    'operational_alerts', (
      select jsonb_build_object(
        'raised', count(*) filter (where o.last_seen_at >= v_since),
        'open', count(*) filter (where o.is_resolved is not true))
      from public.operational_alerts o),
    -- Two counts, each through an index. One count with "in the window or
    -- changed" read all 12,000 scans: 1.4 seconds on 29 December 2026, every
    -- minute while SOC watch is open.
    'security_scans', jsonb_build_object(
      'total', (
        select count(*) from public.security_scan_snapshots s
        where s.scanned_at >= v_since),
      -- However old: a change stays until someone reviews it.
      'unreviewed_changes', (
        select count(*) from public.security_scan_snapshots s
        where s.has_diff and s.acknowledged_at is null)),
    -- The latest scan's findings, whenever it ran. Null before the first scan.
    'latest_scan', (
      select jsonb_build_object('total', s.total_findings, 'errors', s.error_count,
        'warnings', s.warn_count, 'scanned_at', s.scanned_at)
      from public.security_scan_snapshots s
      order by s.scanned_at desc limit 1),
    -- These counters are deleted within hours: they never cover the window.
    'rate_limits', (
      select jsonb_build_object(
        'requests', coalesce(sum(r.request_count), 0),
        'callers', count(distinct r.client_key))
      from public.api_rate_limits r
      where r.window_start >= now() - interval '1 hour'),
    'audit_events', (
      select count(*) from public.audit_logs u where u.created_at >= v_since),
    'role_changes', (
      select count(*) from public.role_audit_log g where g.created_at >= v_since)
  ) into v_result;
  return v_result;
end;
$function$;

create or replace function public.admin_live_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_since timestamptz := now() - interval '1 hour';
  v_result jsonb;
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'since', v_since,
    'measured_at', now(),
    'provider_clicks', (
      select count(*) from public.affiliate_clicks c
      where c.clicked_at >= v_since and c.traffic_flag is null),
    'function_calls', (
      select count(*) from public.edge_function_logs l where l.created_at >= v_since),
    'function_failures', (
      select count(*) from public.edge_function_logs l
      where l.created_at >= v_since
        and (l.status = 'error' or coalesce(l.http_status, 0) >= 500)),
    'function_refusals', (
      select count(*) from public.edge_function_logs l
      where l.created_at >= v_since
        and l.status <> 'error' and l.http_status between 400 and 499),
    'limited_requests', (
      select coalesce(sum(r.request_count), 0) from public.api_rate_limits r
      where r.window_start >= v_since),
    'limited_callers', (
      select count(distinct r.client_key) from public.api_rate_limits r
      where r.window_start >= v_since),
    'csp_reports', (
      select count(*) from public.csp_reports p where p.received_at >= v_since),
    'audit_events', (
      select count(*) from public.audit_logs u where u.created_at >= v_since)
  ) into v_result;
  return v_result;
end;
$function$;

revoke execute on function public.admin_platform_health() from public, anon;
revoke execute on function public.admin_function_stats(integer) from public, anon;
revoke execute on function public.admin_soc_summary(integer) from public, anon;
revoke execute on function public.admin_live_metrics() from public, anon;
grant execute on function public.admin_platform_health() to authenticated, service_role;
grant execute on function public.admin_function_stats(integer) to authenticated, service_role;
grant execute on function public.admin_soc_summary(integer) to authenticated, service_role;
grant execute on function public.admin_live_metrics() to authenticated, service_role;
