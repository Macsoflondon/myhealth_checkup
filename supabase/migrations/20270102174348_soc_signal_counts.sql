-- soc_signal_counts(p_since): how many signals each source and entity raised
-- since a moment, counted in the database.
-- (Fix pass of 31/12/2026: cc-security-19.)
--
-- Why: soc-cluster compares the last hour of signals with the seven days
-- before it. It worked both figures out from rows it had read, and each read
-- stopped at 1,000 rows (500 for scheduled jobs and CSP reports) in no stated
-- order. Past that the seven-day figure was an arbitrary part of the week, so
-- the normal level looked lower than it was and an ordinary hour read as a
-- surge. The 15 low CSP incidents closed by 16/12/2026 hold 89,074 signals
-- between them, far past a read of 500 rows.
--
-- What it returns: one row for each source and entity with a signal at or
-- after p_since. The six sources, their filters and the way an entity is
-- named are those of collectSignals() in supabase/functions/soc-cluster:
-- keep the two in step.
--   protected-call     refused calls, by account, else by network, else "unknown"
--   scraper-alert      alerts nobody has acknowledged, by provider and type
--   operational-alert  alerts not resolved, by source, type and name
--   edge-function      calls that failed, by function
--   cron               clean-up jobs that failed, by job
--   csp                CSP reports, by directive
-- p_since may reach back 31 days at most: the oldest of these logs is kept
-- for 90 days, and the job asks for one hour and seven days.
--
-- Who may call it: the service role (soc-cluster). It reads six logs that
-- only an admin with two-step sign-in may read, so it is a definer function
-- with an empty search path, closed to visitors and sessions.
--
-- Live data: none changed. Read on 31/12/2026, the last seven days held 258
-- failed function calls, 4 CSP reports, 1 refused call and nothing else.
--
-- Undo: drop function public.soc_signal_counts(timestamptz);

create or replace function public.soc_signal_counts(p_since timestamptz)
returns table (source text, entity text, signals bigint)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if p_since is null or p_since < now() - interval '31 days' then
    raise exception 'The start must be within the last 31 days' using errcode = '22023';
  end if;

  return query
  select 'protected-call'::text,
         coalesce(
           p.caller_id::text,
           case when p.ip_address ~ '^[0-9a-f]{64}$'
                then 'network:' || left(p.ip_address, 12)
                else p.ip_address end,
           'unknown'),
         count(*)
    from public.protected_call_log p
   where p.status = 'denied' and p.created_at >= p_since
   group by 2
  union all
  select 'scraper-alert'::text, a.provider_id || ':' || a.alert_type, count(*)
    from public.scraper_alerts a
   where a.acknowledged = false and a.created_at >= p_since
   group by 2
  union all
  select 'operational-alert'::text,
         o.source || ':' || coalesce(o.entity_type, '?') || ':' || coalesce(o.entity_name, '?'),
         count(*)
    from public.operational_alerts o
   where o.is_resolved = false and o.last_seen_at >= p_since
   group by 2
  union all
  select 'edge-function'::text, l.function_name, count(*)
    from public.edge_function_logs l
   where (l.status = 'error' or l.http_status >= 500) and l.created_at >= p_since
   group by 2
  union all
  select 'cron'::text, c.job_name, count(*)
    from public.cron_run_log c
   where c.status = 'error' and c.started_at >= p_since
   group by 2
  union all
  select 'csp'::text, coalesce(r.violated_directive, 'csp'), count(*)
    from public.csp_reports r
   where r.received_at >= p_since
   group by 2;
end;
$function$;

revoke all on function public.soc_signal_counts(timestamptz) from public, anon, authenticated;
grant execute on function public.soc_signal_counts(timestamptz) to service_role;
