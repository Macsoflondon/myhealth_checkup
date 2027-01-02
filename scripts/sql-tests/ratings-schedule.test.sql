-- The ratings check runs once in every 6 hour price sync cycle, after its syncs, on a minute of
-- its own, and the health check judges it by the new schedule.
-- Run through run-ratings-schedule.sh only. Never load into a real project.
\set ON_ERROR_STOP 1

create table public.provider_ratings (provider_id text primary key);
-- The job as migration 20261229150300 left it, with the real command.
select cron.schedule('refresh-provider-ratings', '50 2 * * *',
  $$select public.call_edge_with_service_role('https://clvuioagsgfadynuvodj.supabase.co/functions/v1/refresh-trustpilot-ratings', '{}'::jsonb);$$) \g /dev/null
create temp table jobs_before as select * from cron.job;

-- The minutes of a day (0 to 1439) a daily or more frequent schedule starts at.
create function pg_temp.field(p text, p_max int) returns setof int language sql as $$
  select n from generate_series(0, p_max) n
   where p = '*' or (p like '*/%' and n % substr(p, 3)::int = 0)
      or (p ~ '^[\d,]+$' and n = any (string_to_array(p, ',')::int[])) $$;
create function pg_temp.starts(p text) returns setof int language sql as $$
  select h * 60 + m from pg_temp.field(split_part(p, ' ', 2), 23) h, pg_temp.field(split_part(p, ' ', 1), 59) m $$;
create function pg_temp.schedule_of(p text) returns text language sql as $$ select schedule from cron.job where jobname = p $$;
create view pg_temp.cycle as
  select s.job_name, j.schedule from public.mhc_price_sync_jobs() s left join cron.job j on j.jobname = s.job_name;
create function pg_temp.clashes(p_schedule text) returns text language sql as $$
  select string_agg(distinct j.jobname, ', ' order by j.jobname) from cron.job j, pg_temp.starts(j.schedule) s
   where j.jobname <> 'refresh-provider-ratings' and j.schedule <> '* * * * *'
     and s in (select pg_temp.starts(p_schedule)) $$;

select check_that((select count(*) = 15 and bool_and(private.cron_longest_gap(schedule) = '6 hours') from pg_temp.cycle),
  'all 15 price sync jobs run every 6 hours');
select check_that(pg_temp.clashes('50 */6 * * *') like '%soc-cluster-every-5-min%system-health-check%', 'the clash check finds the jobs at minute 50');

\ir ../../supabase/migrations/20270102131122_provider_ratings_every_6_hours.sql

select check_that(pg_temp.schedule_of('refresh-provider-ratings') = '52 */6 * * *', 'the ratings job runs at minute 52 of every sixth hour');
select check_that((select array_agg(s order by s) = array[52, 412, 772, 1132] from pg_temp.starts(pg_temp.schedule_of('refresh-provider-ratings')) s),
  'that is 00:52, 06:52, 12:52 and 18:52');
select check_that((select bool_and(private.cron_longest_gap(c.schedule) = private.cron_longest_gap(pg_temp.schedule_of('refresh-provider-ratings'))) from pg_temp.cycle c),
  'its interval is the interval of every price sync job');
select check_that((select bool_and((select count(*) from pg_temp.starts(pg_temp.schedule_of('refresh-provider-ratings')) r
    where r / 360 = s / 360 and r > s) = 1) from pg_temp.cycle c, pg_temp.starts(c.schedule) s),
  'each price sync is followed by exactly one ratings check in its own cycle');
select check_that((select bool_and(split_part(pg_temp.schedule_of('refresh-provider-ratings'), ' ', 1)::int - split_part(pg_temp.schedule_of(n), ' ', 1)::int >= 7)
    from unnest(array['randox-kit-images', 'promote-provider-tests-6h', 'mhc-reconcile-delisted-6h', 'refresh-provider-test-biomarkers-6h']) n),
  'it starts at least 7 minutes after the four follow-up jobs');
select check_that(pg_temp.clashes(pg_temp.schedule_of('refresh-provider-ratings')) is null, 'no other job but the every-minute ones starts at its minute');
select check_that(not exists (select from ((table jobs_before except table cron.job) union all (table cron.job except table jobs_before)) d
    where d.jobname <> 'refresh-provider-ratings') and (select count(*) from cron.job) = (select count(*) from jobs_before),
  'no other job changed, and none was added');
select check_that((select (n.jobid, n.command, n.active) = (b.jobid, b.command, b.active) from cron.job n join jobs_before b using (jobname) where jobname = 'refresh-provider-ratings'),
  'the job keeps its number, its command and its state');
select check_that(obj_description('public.provider_ratings'::regclass) like '%every six hours%', 'the table comment gives the new interval');

-- The health check's verdict, from the real function.
create function pg_temp.ran(p_job text, p_ago interval, p_fn text, p_http int, p_reason text default null) returns void language sql as $$
  insert into cron.job_run_details (jobid, status, start_time, return_message) select jobid, 'succeeded', now() - p_ago, '1 row' from cron.job where jobname = p_job;
  insert into public.edge_function_logs (function_name, status, http_status, duration_ms, error_message, triggered_by, created_at)
  values (p_fn, case when p_http < 400 then 'success' else 'error' end, p_http, 2000, p_reason, 'cron', now() - p_ago + interval '3 seconds') $$;
create function pg_temp.verdict(p_job text) returns text language sql as $$
  select concat_ws(' ', coalesce(ok::text, 'none'), counts::text, detail) from private.scheduled_job_outcomes() where jobname = p_job $$;

select pg_temp.ran('refresh-provider-ratings', '8 hours', 'refresh-trustpilot-ratings', 200);
select check_that(pg_temp.verdict('refresh-provider-ratings') = 'true false', 'a good run 8 hours ago is healthy');
update cron.job_run_details set start_time = start_time - interval '90 minutes';
select check_that(pg_temp.verdict('refresh-provider-ratings') like 'false true It has not started since % It should start at least every 6 hours.',
  'a job silent for more than 9 hours is late, not 36 hours as before');

-- Neither side stands in for the other.
truncate cron.job_run_details, public.edge_function_logs;
update cron.job set command = 'select net.http_get(url:=''https://clvuioagsgfadynuvodj.supabase.co/functions/v1/mhc-randox-scrape'')' where jobname = 'mhc-randox';
select pg_temp.ran('mhc-randox', '60 minutes', 'mhc-randox-scrape', 200);
insert into public.scrape_runs (provider_id, status, started_at) values ('randox', 'success', now() - interval '60 minutes' + interval '1 second');
select pg_temp.ran('refresh-provider-ratings', '20 minutes', 'refresh-trustpilot-ratings', 502, 'HTTP 502: Ratings were not fully refreshed.');
select check_that(pg_temp.verdict('refresh-provider-ratings') like 'false true % answered: HTTP 502: Ratings were not fully refreshed.', 'a failed ratings check is reported at once, with its reason');
select check_that(pg_temp.verdict('mhc-randox') = 'true false', 'and the price sync of the same cycle stays healthy');
truncate cron.job_run_details, public.edge_function_logs, public.scrape_runs;
select pg_temp.ran('mhc-randox', '60 minutes', 'mhc-randox-scrape', 502, 'HTTP 502: The run failed');
select pg_temp.ran('refresh-provider-ratings', '20 minutes', 'refresh-trustpilot-ratings', 200);
select check_that(pg_temp.verdict('mhc-randox') like 'false%' and pg_temp.verdict('refresh-provider-ratings') = 'true false', 'a failed price sync leaves the ratings check healthy');
update cron.job set command = 'select 1' where jobname = 'mhc-randox';

-- Safe to run twice, and the rollback puts everything back.
\ir ../../supabase/migrations/20270102131122_provider_ratings_every_6_hours.sql
select check_that((select count(*) = 1 from cron.job where jobname = 'refresh-provider-ratings'), 'a second run adds no second job');
\i :rollback
select check_that(not exists ((table jobs_before except table cron.job) union all (table cron.job except table jobs_before)), 'the rollback restores every job exactly');
select check_that(obj_description('public.provider_ratings'::regclass) like '%page once a day and never%', 'the rollback restores the table comment');
\echo ALL PASSED
