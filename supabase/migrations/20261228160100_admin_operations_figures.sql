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
--     admin_platform_health()        health checks, open incidents, open alerts
--     admin_function_stats(hours)    calls, failures and timings per function
--     admin_soc_summary(days)        what each security source recorded
--     admin_live_metrics()           the last hour
--
--   A failure is a row edge_function_logs marks "error" (a scheduled or server
--   call that was refused, or any crash) or any 5xx. A visitor or admin who is
--   refused with a 4xx got the right answer: that is counted as refused.
--
-- ROLLBACK
--   drop function public.admin_platform_health();
--   drop function public.admin_function_stats(integer);
--   drop function public.admin_soc_summary(integer);
--   drop function public.admin_live_metrics();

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
    'checks', (
      select jsonb_build_object(
        'total', count(*),
        'last_checked_at', max(c.last_checked_at),
        'problems', coalesce(
          jsonb_agg(jsonb_build_object(
            'check_id', c.check_id, 'label', c.label, 'status', c.status,
            'detail', c.detail, 'failing_since', c.failing_since)
            order by c.failing_since, c.check_id)
          filter (where c.status <> 'ok'), '[]'::jsonb))
      from public.system_health_state c),
    'incidents', (
      select coalesce(jsonb_object_agg(s.severity, s.n), '{}'::jsonb)
      from (
        select i.severity, count(*) as n
        from public.soc_incidents i
        where i.status in ('open', 'acknowledged')
        group by i.severity) s),
    'open_alerts', (
      select count(*) from public.scraper_alerts a where not a.acknowledged),
    'open_critical_alerts', (
      select count(*) from public.scraper_alerts a
      where not a.acknowledged and a.severity = 'critical')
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
        'low', count(*) filter (where i.severity in ('low', 'info')),
        'acknowledged', count(*) filter (where i.status = 'acknowledged'))
      from public.soc_incidents i
      where i.status in ('open', 'acknowledged')),
    'functions', (
      select jsonb_build_object(
        'calls', count(*),
        'failures', count(*) filter (where l.status = 'error' or coalesce(l.http_status, 0) >= 500),
        'refused', count(*) filter (where l.status <> 'error' and l.http_status between 400 and 499))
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
        'failed', count(*) filter (where d.status = 'failed'))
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
        'open', count(*) filter (where not o.is_resolved))
      from public.operational_alerts o),
    'security_scans', (
      select jsonb_build_object(
        'total', count(*) filter (where s.scanned_at >= v_since),
        'unreviewed_changes', count(*) filter (where s.has_diff and s.acknowledged_at is null))
      from public.security_scan_snapshots s
      where s.scanned_at >= v_since or s.has_diff),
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
