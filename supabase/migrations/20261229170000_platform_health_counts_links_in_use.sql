-- Platform health: count the links in use, and the master tests that have one.
--
-- WHY
--   The Platform health tab said "750 master tests, 853 links to provider
--   tests". 853 is every row of provider_test_mapping. The promotion job never
--   deletes a link: it marks one discontinued when its test is taken off sale
--   or moves to another master test. On 29 December 2026, 765 links were in
--   use (one for each listed test) and 88 were discontinued, so the figure was
--   88 too high and would have grown with every test taken off sale.
--
-- WHAT
--   admin_platform_health() is the function of migration 20261229160100 with
--   two changes in its catalogue figures:
--     provider_links        links in use only (765 on 29/12/2026)
--     master_tests_linked   new: active master tests with a link in use (672
--                           of 750), so the tab can say how many have none
--   Nothing else in the function changes, and no row changes.
--
-- ROLLBACK
--   Run the function definition of 20261229160100_admin_operations_figures.sql
--   again.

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
      -- A discontinued link is kept as a record and links nothing.
      'provider_links', (
        select count(*) from public.provider_test_mapping l
        where l.availability_status = 'available'),
      'master_tests_linked', (
        select count(distinct l.test_master_id)
        from public.provider_test_mapping l
        join public.tests_master m on m.id = l.test_master_id and m.is_active
        where l.availability_status = 'available')),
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

revoke execute on function public.admin_platform_health() from public, anon;
grant execute on function public.admin_platform_health() to authenticated, service_role;
