-- One promotion run at a time, recorded from the moment it starts.
--
-- WHY
--   CAT-23  The six-hourly job and the button in Crux Control could overlap.
--           Each run reads everything, plans and then writes, so two runs could
--           each create a master test for the same new listing.
--   CAT-15  A run wrote its scrape_run_log row only at the end. One that failed
--           left nothing, and Crux Control's "Running" state could never show.
--           The cron command also sent a "since" value that nothing reads.
--
-- WHAT
--   begin_promotion_run() writes the run's row as running and returns its id,
--   or returns null while another run is working. A run older than seven
--   minutes was cut off (the platform ends a function sooner) and holds nothing
--   back. promote-provider-tests calls it first and completes the row.
--   The cron job keeps its name and its times (35 minutes past 00, 06, 12, 18).
--
-- LIVE DATA
--   Nothing changes when this runs, except the text of one cron command.
--
-- ROLLBACK
--   drop function if exists public.begin_promotion_run();
--   select cron.schedule('promote-provider-tests-6h', '35 */6 * * *', $c$select public.call_edge_with_service_role('https://clvuioagsgfadynuvodj.supabase.co/functions/v1/promote-provider-tests', jsonb_build_object('since', (now() - interval '7 hours')::text));$c$);

create or replace function public.begin_promotion_run()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  -- admin_set_test_master() takes the same lock, so a test cannot change master
  -- between this check and the row below.
  perform pg_advisory_xact_lock(hashtext('promote-provider-tests'));
  if exists (
    select 1 from public.scrape_run_log l
    where l.trigger_source = 'promote-provider-tests' and l.status = 'running'
      and l.started_at > now() - interval '7 minutes'
  ) then
    return null;
  end if;
  insert into public.scrape_run_log (started_at, status, trigger_source)
    values (now(), 'running', 'promote-provider-tests')
    returning id into v_id;
  return v_id;
end;
$$;

comment on function public.begin_promotion_run() is
  'Starts the log row of a promotion run and returns its id, or null while another run is working. Called by promote-provider-tests.';
revoke all on function public.begin_promotion_run() from public, anon, authenticated;
grant execute on function public.begin_promotion_run() to service_role;

-- lovable-cron-fallback-reviewed: same job, same times, no unread argument.
do $$
begin
  if to_regnamespace('cron') is null then
    return;
  end if;
  -- A schedule call with a known name changes that job and keeps its history.
  perform cron.schedule('promote-provider-tests-6h', '35 */6 * * *',
    'select public.call_edge_with_service_role(''https://clvuioagsgfadynuvodj.supabase.co/functions/v1/promote-provider-tests'', ''{}''::jsonb);');
end $$;
