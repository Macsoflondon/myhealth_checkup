-- Approved by the owner on 02/01/2027 as migration 20270102131122.
-- Final file: supabase/migrations/20270102131122_provider_ratings_every_6_hours.sql.
-- Tests: scripts/sql-tests/run-ratings-schedule.sh.
--
-- Checks the provider-stated ratings once in every 6 hour price sync cycle instead of once a day.
--
-- Before: refresh-provider-ratings at 50 2 * * *  (02:50 UTC, once a day)
-- After:  refresh-provider-ratings at 52 */6 * * * (00:52, 06:52, 12:52 and 18:52 UTC)
--
-- Why its own job at a fixed minute, not a step that a price sync starts: the two then share nothing.
-- pg_cron starts this job whatever the syncs did, and the job only queues one request, so a rating
-- that cannot be read has no sync to delay, fail or change.
--
-- Why minute 52. The cycle's last sync starts at :32, then come :34 randox-kit-images, :35
-- promote-provider-tests-6h, :41 mhc-reconcile-delisted-6h and :45 refresh-provider-test-biomarkers-6h
-- (14 seconds at most). No job but the two that run every minute starts at :52. :50 is taken by
-- the 5 and 10 minute jobs, and :58 by mhc-shopify-prefetch. A run takes at most 2 minutes: 4
-- providers, 2 requests each, 15 seconds a request.
--
-- The job keeps its name and its command. The health check reads the schedule, so without a change
-- it calls the job late 9 hours after its last start (36 hours before).
--
-- Order: 1. deploy refresh-trustpilot-ratings without its once-a-day limit, 2. apply this,
-- 3. publish the site, whose text then says "about every 6 hours". With the old function, three of
-- the four daily runs would read nothing.
--
-- Time: if the job's last start is more than 9 hours ago when this is applied, the health check
-- reports it as late until the next :52 run. Apply it within 9 hours of a run to avoid that.
--
-- Live rows changed: the schedule of 1 cron job, and 1 table comment. No rating changes.

begin;

select cron.schedule(
  'refresh-provider-ratings',
  '52 */6 * * *',
  $$select public.call_edge_with_service_role('https://clvuioagsgfadynuvodj.supabase.co/functions/v1/refresh-trustpilot-ratings', '{}'::jsonb);$$
);

-- pg_cron keeps one job per name and role, so another role would add a second job.
do $$
begin
  if (select count(*) from cron.job where jobname = 'refresh-provider-ratings') <> 1 then
    raise exception 'refresh-provider-ratings must be exactly one job';
  end if;
end $$;

comment on table public.provider_ratings is
  'One row per provider: the overall review score the provider states on its own website, not verified by us. Written only by refresh-trustpilot-ratings (service role), which reads the provider''s page every six hours and never a review platform.';

commit;

-- Rollback:
-- begin;
-- select cron.schedule(
--   'refresh-provider-ratings',
--   '50 2 * * *',
--   $$select public.call_edge_with_service_role('https://clvuioagsgfadynuvodj.supabase.co/functions/v1/refresh-trustpilot-ratings', '{}'::jsonb);$$
-- );
-- comment on table public.provider_ratings is
--   'One row per provider: the overall review score the provider states on its own website, not verified by us. Written only by refresh-trustpilot-ratings (service role), which reads the provider''s page once a day and never a review platform.';
-- commit;
