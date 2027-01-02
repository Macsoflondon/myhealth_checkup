-- Approved by the owner on 02/01/2027: docs/access-rules-review-2027-01-02-ratings-every-6-hours.sql,
-- after refresh-trustpilot-ratings was deployed without its once-a-day limit (version 195).
-- Checks the provider-stated ratings at minute 52 of every sixth hour, after each price sync cycle,
-- instead of once a day at 02:50 UTC. Reasons, order and timing are in that file.
-- Live rows changed: the schedule of 1 cron job, and 1 table comment. No rating changes.
-- Tests: scripts/sql-tests/run-ratings-schedule.sh.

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
