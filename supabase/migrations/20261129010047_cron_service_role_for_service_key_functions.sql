-- Task audit 27 Nov 2026, action 1.
-- price-alert-checker, scraper-health-check, scrape-popular-tests and
-- verify-provider-images accept only Authorization: Bearer <service role key>.
-- Their cron jobs called public.call_edge_with_automations(), which sends the
-- automations_apikey, so every scheduled run returned 401 while pg_cron logged
-- success. Move them to public.call_edge_with_service_role(), the helper
-- already used by promote-provider-tests-6h. Schedules and bodies unchanged.
do $$
declare
  r record;
begin
  for r in
    select jobid, jobname, command from cron.job
    where jobname in (
      'check-price-alerts-every-6-hours-v2',
      'mhc-nightly-scrape-health-check',
      'refresh-popular-tests-daily',
      'verify-provider-images-weekly'
    )
  loop
    if r.command not like '%public.call_edge_with_automations(%' then
      raise exception 'Unexpected command for %', r.jobname;
    end if;
    perform cron.alter_job(
      r.jobid,
      command := replace(r.command, 'public.call_edge_with_automations(', 'public.call_edge_with_service_role(')
    );
  end loop;
  if (select count(*) from cron.job where jobname in (
      'check-price-alerts-every-6-hours-v2','mhc-nightly-scrape-health-check',
      'refresh-popular-tests-daily','verify-provider-images-weekly')
      and command like '%call_edge_with_service_role(%') <> 4 then
    raise exception 'Expected 4 jobs moved to call_edge_with_service_role';
  end if;
end $$;