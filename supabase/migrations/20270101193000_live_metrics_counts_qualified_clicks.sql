-- Live metrics counts provider clicks by the rule the Clicks section uses.
--
-- What was wrong (review pass 1, Crux Control, C19): admin_live_metrics() counted
-- every click of the last hour that was not marked as automated on arrival. A
-- page sweep (ten or more clicks on one page inside 120 seconds) is marked by
-- nothing on arrival: os_clicks_summary() takes it out when it counts. So Live
-- metrics showed sweeps as provider clicks and the Clicks section did not, and
-- the two disagreed about the same hour. Read on live on 31/12/2026: 220 of the
-- 262 clicks with no mark were inside a sweep.
--
-- What it adds:
--  1. private.qualified_click_count(from, to): the number os_clicks_summary()
--     calls "qualified" for that span, by the same two rules (no mark from
--     arrival, not in a sweep). The scenario suite holds the two equal.
--  2. public.admin_live_metrics(), replaced: provider_clicks is that count for
--     the last hour. Nothing else in it changes. The definition replaced is the
--     one of 20261229160100.
--
-- Live data: no row changes.
--
-- Undo: run the admin_live_metrics() statement of 20261229160100 again, then
--   drop function private.qualified_click_count(timestamptz, timestamptz);

create or replace function private.qualified_click_count(
  p_from timestamptz,
  p_to timestamptz
)
returns bigint
language sql
stable
set search_path = ''
as $function$
  with base as (
    -- fwd: clicks on the same page in the 120 seconds from this one.
    select
      c.clicked_at, c.source_page, c.traffic_flag,
      count(*) over (
        partition by c.source_page
        order by c.clicked_at
        range between current row and interval '120 seconds' following
      ) as fwd
    from public.affiliate_clicks c
    where c.clicked_at >= p_from - interval '120 seconds'
      and c.clicked_at < p_to + interval '120 seconds'
  ), swept as (
    -- A click is in a sweep when some 120-second span that starts at or
    -- before it, and reaches it, holds 10 or more clicks.
    select
      b.clicked_at, b.traffic_flag,
      coalesce(bool_or(b.fwd >= 10) over (
        partition by b.source_page
        order by b.clicked_at
        range between interval '120 seconds' preceding and current row
      ), false) as in_sweep
    from base b
  )
  select count(*)
  from swept s
  where s.clicked_at >= p_from
    and s.clicked_at < p_to
    and s.traffic_flag is null
    and not s.in_sweep;
$function$;

revoke all on function private.qualified_click_count(timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
comment on function private.qualified_click_count(timestamptz, timestamptz) is
  'Provider clicks in a span that no arrival check marked and that are not part of a page sweep (ten or more clicks on one page inside 120 seconds): the count os_clicks_summary() calls qualified. Read by admin_live_metrics().';

create or replace function public.admin_live_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_now timestamptz := now();
  v_since timestamptz := v_now - interval '1 hour';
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
    'measured_at', v_now,
    'provider_clicks', private.qualified_click_count(v_since, v_now),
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

revoke execute on function public.admin_live_metrics() from public, anon;
grant execute on function public.admin_live_metrics() to authenticated, service_role;
