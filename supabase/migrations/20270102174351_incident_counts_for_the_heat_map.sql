-- admin_soc_incident_counts(): active incidents counted by source and
-- severity, for the heat map on SOC watch.
-- (Fix pass of 31/12/2026: cc-security-18.)
--
-- Why: the heat map added up the incidents listed on the page, and the list
-- holds the newest 200. With more than 200 active incidents it showed lower
-- figures and did not say so. A total is counted in the database, never from
-- a page of loaded rows.
--
-- What it returns: one row for each source and severity that has an open or
-- acknowledged incident, with how many. No row means none is active.
--
-- Who may call it: an admin with two-step sign-in, checked inside, as
-- admin_soc_summary() does. Sessions hold EXECUTE, visitors do not.
--
-- Live data: none changed. Read on 31/12/2026: 3 active incidents (2 low CSP,
-- 1 high edge-function), so the old page and the new one show the same
-- figures today.
--
-- Undo: drop function public.admin_soc_incident_counts();

create or replace function public.admin_soc_incident_counts()
returns table (source text, severity text, incidents bigint)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if public.has_role(auth.uid(), 'admin'::public.app_role) is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;

  return query
  select i.source, i.severity, count(*)
    from public.soc_incidents i
   where i.status in ('open', 'acknowledged')
   group by i.source, i.severity
   order by i.source, i.severity;
end;
$function$;

revoke all on function public.admin_soc_incident_counts() from public, anon;
grant execute on function public.admin_soc_incident_counts() to authenticated, service_role;
