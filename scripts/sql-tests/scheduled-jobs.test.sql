-- What each scheduled job really did: private.scheduled_job_outcomes(), the
-- emails that follow, the watch on the health check itself, and the logging
-- faults fixed with them (migrations 20261229150100, 20261229150200 and
-- 20270102132555).
-- Run with scripts/sql-tests/run-system-health.sh.
\set ON_ERROR_STOP 1

-- Every schedule in use on 29/12/2026, and patterns we do not read.
select public.check_that(private.cron_longest_gap(s) is not distinct from g, 'longest gap of "' || s || '" is ' || coalesce(g::text, 'unknown'))
from (values ('* * * * *', interval '1 minute'), ('*/5 * * * *', '5 minutes'), ('*/15 * * * *', '15 minutes'), ('5 * * * *', '1 hour'),
  ('8 */6 * * *', '6 hours'), ('0 1,7,13,19 * * *', '6 hours'), ('58 5,11,17,23 * * *', '6 hours'), ('0 1,2 * * *', '23 hours'), ('15 5 * * *', '24 hours'),
  ('15 3 * * 1', '7 days'), ('0 0 1 * *', null), ('0 9 * * 1-5', null), ('30 seconds', null), ('', null), ('*/0 * * * *', null)) v(s, g);

insert into cron.job (jobname, schedule, command)
select j, s, case when f like '/%' then 'select public.call_edge_with_service_role(''https://clvuioagsgfadynuvodj.supabase.co/functions/v1' || f || ''', ''{}''::jsonb);' else f end
from (values
  ('soc-cluster-every-5-min', '*/5 * * * *', '/soc-cluster'),
  ('refresh-popular-tests-daily', '30 4 * * *', '/scrape-popular-tests'),
  ('promote-provider-tests-6h', '35 */6 * * *', '/promote-provider-tests'),
  ('url-verification-daily', '15 5 * * *', '/scrape-and-verify'),
  ('aggregate-provider-blogs', '0 4 * * *', '/blog-aggregate'),
  ('mhc-lola', '8 */6 * * *', '/mhc-shopify-sync?provider=lola-health&page=1'),
  ('mhc-medichecks-p1', '0 */6 * * *', '/mhc-medichecks-sync?page=1'),
  ('mhc-medichecks-p2', '2 */6 * * *', '/mhc-medichecks-sync?page=2'),
  ('mhc-edge', '32 */6 * * *', '/mhc-edge-sync?provider=sports-blood-tests'),
  ('mhc-shopify-prefetch', '58 5,11,17,23 * * *', 'select public.mhc_prefetch_shopify_feeds()'),
  ('cleanup-csp-reports-weekly', '15 3 * * 0', 'select public.run_logged_cleanup(''cleanup_csp_reports'', ''DELETE FROM public.csp_reports'');'),
  ('cleanup-protected-call-log', '15 3 * * *', 'SELECT public.cleanup_protected_call_log();'),
  ('refresh-catalogue-cache', '* * * * *', 'select cache.refresh_unified_provider_tests()')) v(j, s, f);

create function pg_temp.ran(p_job text, p_ago interval, p_status text default 'succeeded', p_message text default '1 row') returns void language sql as $$
  insert into cron.job_run_details (jobid, status, start_time, return_message) select jobid, p_status, now() - p_ago, p_message from cron.job where jobname = p_job $$;
-- A function's log row: written when it ends.
create function pg_temp.logged(p_fn text, p_ago interval, p_http int default 200, p_seconds int default 3, p_reason text default null, p_by text default 'cron') returns void language sql as $$
  insert into public.edge_function_logs (function_name, status, http_status, duration_ms, error_message, triggered_by, created_at)
  values (p_fn, case when p_http < 400 then 'success' else 'error' end, p_http, p_seconds * 1000, p_reason, p_by, now() - p_ago + make_interval(secs => p_seconds + 1)) $$;
create function pg_temp.synced(p_provider text, p_ago interval, p_status text default 'success', p_seen int default 95, p_errors jsonb default '[]') returns void language sql as $$
  insert into public.scrape_runs (provider_id, status, started_at, tests_seen, errors) values (p_provider, p_status, now() - p_ago + interval '1 second', p_seen, p_errors) $$;
create function pg_temp.job(p_job text) returns text language sql as $$
  select concat_ws(' ', coalesce(ok::text, 'none'), counts::text, failed_runs::text, '|', detail) from private.scheduled_job_outcomes() where jobname = p_job $$;
create function pg_temp.fresh() returns void language sql as $$
  delete from cron.job_run_details where true; delete from public.edge_function_logs where true; delete from public.scrape_runs where true;
  delete from public.scrape_run_log where true; delete from public.system_health_state where true; delete from public.cron_run_log where true $$;

-- A job that has not run yet has no verdict.
select public.check_that(pg_temp.job('mhc-lola') = 'none |', 'no run, no verdict');

-- The popular tests job of 16 and 23 to 27 December: cut off, no log row, and
-- pg_cron says succeeded.
select pg_temp.ran('refresh-popular-tests-daily', '5 minutes');
select public.check_that(pg_temp.job('refresh-popular-tests-daily') like 'none%', 'still running: no verdict yet');
select pg_temp.fresh(), pg_temp.ran('refresh-popular-tests-daily', '9 minutes');
select public.check_that(pg_temp.job('refresh-popular-tests-daily') like 'false true 1 | The run at % The function scrape-popular-tests never finished: it was cut off, or the call did not reach it.', 'a missing finish is a failure');
select pg_temp.logged('scrape-popular-tests', '9 minutes', 200, 188);
select public.check_that(pg_temp.job('refresh-popular-tests-daily') like 'true false 0%', 'a run that ends after three minutes is matched');

-- Error answers, with the function's own reason.
select pg_temp.fresh(), pg_temp.ran('promote-provider-tests-6h', '1 hour'), pg_temp.logged('promote-provider-tests', '1 hour', 500, 16, 'HTTP 500: 2 of 764 listed tests are not mapped.');
select public.check_that(pg_temp.job('promote-provider-tests-6h') like 'false true 1 | The run at % The function promote-provider-tests did not do its work: 2 of 764 listed tests are not mapped.', 'an error answer is a failure, with its reason');
-- A call by someone else is not the job's.
select pg_temp.fresh(), pg_temp.ran('promote-provider-tests-6h', '1 hour'), pg_temp.logged('promote-provider-tests', '1 hour', 200, 16, null, 'service');
select public.check_that(pg_temp.job('promote-provider-tests-6h') like 'false%never finished%', 'a server call at the same time does not stand in for the job');
-- Preview copies: refused calls next to the real one.
select pg_temp.fresh(), pg_temp.ran('promote-provider-tests-6h', '4 minutes'), pg_temp.logged('promote-provider-tests', '4 minutes', 401, 1, 'HTTP 401');
select public.check_that(pg_temp.job('promote-provider-tests-6h') like 'none%', 'a refused call is not judged while the real one may be running');
select pg_temp.logged('promote-provider-tests', '4 minutes', 200, 60);
select public.check_that(pg_temp.job('promote-provider-tests-6h') like 'true%', 'the real call wins over a copy''s refused one');
select pg_temp.fresh(), pg_temp.ran('promote-provider-tests-6h', '1 hour'), pg_temp.logged('promote-provider-tests', '1 hour', 401, 1, 'HTTP 401');
select public.check_that(pg_temp.job('promote-provider-tests-6h') like 'false true 1 |%The function promote-provider-tests refused the request and gave no reason.', 'a job that is refused itself is a failure');
-- No status code reaches the owner, with a reason or without one, in the log's old form or its new one.
do $$
declare c record; said text;
begin
  for c in select * from (values
    (500, 'HTTP 500', 'had a fault and gave no reason.'), (504, null, 'took too long and gave no reason.'), (null, null, 'stopped with an error and gave no reason.'),
    (429, 'HTTP 429', 'had too many requests and gave no reason.'), (404, 'HTTP 404: ', 'was not found and gave no reason.'),
    (500, 'It had a fault and gave no reason.', 'had a fault and gave no reason.'), (null, 'boom', 'did not do its work: boom'), (423, 'HTTP 423: Frozen.', 'was stopped by the freeze on price syncs.'),
    (502, 'Two links failed.', 'did not do its work: Two links failed.'), (502, 'HTTP 5021 links', 'did not do its work: HTTP 5021 links')) v(http, stored, want)
  loop
    perform pg_temp.fresh(), pg_temp.ran('promote-provider-tests-6h', '1 hour');
    insert into public.edge_function_logs (function_name, status, http_status, duration_ms, error_message, triggered_by, created_at)
      values ('promote-provider-tests', 'error', c.http, 1000, c.stored, 'cron', now() - interval '59 minutes 58 seconds');
    said := pg_temp.job('promote-provider-tests-6h');
    perform public.check_that(said like '%: The function promote-provider-tests ' || c.want, format('told in words: %s, %s', c.http, c.stored));
  end loop;
end $$;

-- A job that runs every five minutes must fail twice in a row.
select pg_temp.fresh(), pg_temp.ran('soc-cluster-every-5-min', '19 minutes'), pg_temp.ran('soc-cluster-every-5-min', '14 minutes'), pg_temp.ran('soc-cluster-every-5-min', '9 minutes'), pg_temp.ran('soc-cluster-every-5-min', '4 minutes');
select pg_temp.logged('soc-cluster', '19 minutes'), pg_temp.logged('soc-cluster', '14 minutes'), pg_temp.logged('soc-cluster', '9 minutes', 500, 2, 'HTTP 500');
select public.check_that(pg_temp.job('soc-cluster-every-5-min') like 'false false 1%', 'one failed run of a frequent job is counted, not down');
select pg_temp.logged('soc-cluster', '4 minutes', 500, 2, 'HTTP 500');
select public.check_that(pg_temp.job('soc-cluster-every-5-min') like 'false true 2 | The last two runs had problems. The run at %', 'two in a row are down');
delete from public.edge_function_logs where created_at > now() - interval '5 minutes';
select pg_temp.logged('soc-cluster', '4 minutes');
select public.check_that(pg_temp.job('soc-cluster-every-5-min') like 'true false 0%', 'one good run ends it');
-- A call that took five minutes belongs to its own run, not to the next one.
select pg_temp.fresh(), pg_temp.ran('soc-cluster-every-5-min', '15 minutes'), pg_temp.ran('soc-cluster-every-5-min', '10 minutes'), pg_temp.logged('soc-cluster', '15 minutes', 200, 320);
select public.check_that(pg_temp.job('soc-cluster-every-5-min') like 'false false 1%never finished%', 'a slow call is not counted for the next run');

-- SQL that fails, and SQL that hangs.
select pg_temp.fresh(), pg_temp.ran('cleanup-protected-call-log', '2 hours', 'failed', E'ERROR:  boom\nCONTEXT: x');
select public.check_that(pg_temp.job('cleanup-protected-call-log') like 'false true 1 | The run at % ERROR: boom CONTEXT: x', 'failed SQL is a failure');
select pg_temp.fresh(), pg_temp.ran('cleanup-protected-call-log', '40 minutes', 'running');
select public.check_that(pg_temp.job('cleanup-protected-call-log') like 'false true 1 |%has not finished.', 'SQL still running after half an hour is a failure');

-- A job that stopped starting, from the stored last start.
select pg_temp.fresh();
insert into public.system_health_state (check_id, label, status, last_run_at) values
  ('cron:cleanup-protected-call-log', 'x', 'ok', now() - interval '37 hours'), ('cron:cleanup-csp-reports-weekly', 'x', 'ok', now() - interval '8 days'),
  ('cron:refresh-catalogue-cache', 'x', 'ok', now() - interval '10 minutes');
select public.check_that(pg_temp.job('cleanup-protected-call-log') like 'false true 1 | It has not started since % It should start at least every day.', 'a daily job silent for 37 hours is a failure');
select public.check_that(pg_temp.job('cleanup-csp-reports-weekly') like 'none%', 'a weekly job 8 days old is not late yet');
select public.check_that(pg_temp.job('refresh-catalogue-cache') like 'none%', 'a minute job gets 15 minutes of grace');

-- Price syncs: what the run read, not only that it answered.
select pg_temp.fresh(), pg_temp.ran('mhc-lola', '1 hour'), pg_temp.logged('mhc-shopify-sync', '1 hour'), pg_temp.synced('lola-health', '1 hour', 'success', 0);
select public.check_that(pg_temp.job('mhc-lola') like 'false true 1 |%The sync read no listed test.', 'the empty Lola runs of 10 to 14 December are failures');
delete from public.scrape_runs where true;
select public.check_that(pg_temp.job('mhc-lola') like 'false true 1 |%left no record of its run.', 'a sync that records nothing is a failure');
select pg_temp.synced('lola-health', '1 hour', 'error', 0, '[{"message": "The sitemap answered HTTP 503"}]');
select public.check_that(pg_temp.job('mhc-lola') like 'false true 1 |%The sync failed: The sitemap answered HTTP 503.', 'a failed sync carries its reason');
delete from public.scrape_runs where true;
select pg_temp.synced('lola-health', '1 hour', 'running', 0);
select public.check_that(pg_temp.job('mhc-lola') like 'false true 1 |%started and never finished.', 'a sync left running is a failure');
delete from public.scrape_runs where true;
select pg_temp.synced('lola-health', '1 hour', 'partial', 94, '[{"message": "the page answered HTTP 503."}, {"message": "b"}]');
select public.check_that(pg_temp.job('mhc-lola') like 'false false 1 |%The sync did part of its work: the page answered HTTP 503 (and 1 more).', 'one partial sync is counted, not down');
update public.scrape_runs set errors = errors || '[{"message": "9 of 9 prices are wrong, so no price was written and no test was added"}]' where provider_id = 'lola-health';
select public.check_that(pg_temp.job('mhc-lola') like '%did part of its work: 9 of 9 prices are wrong, so no price was written and no test was added (and 2 more).', 'a sync that held its prices back gives that reason first');
select pg_temp.fresh(), pg_temp.ran('mhc-lola', '7 hours'), pg_temp.ran('mhc-lola', '1 hour'), pg_temp.logged('mhc-shopify-sync', '7 hours'), pg_temp.logged('mhc-shopify-sync', '1 hour'),
  pg_temp.synced('lola-health', '7 hours', 'partial'), pg_temp.synced('lola-health', '1 hour', 'partial');
select public.check_that(pg_temp.job('mhc-lola') like 'false true 2 |%', 'two partial syncs in a row are down');
update public.scrape_runs set status = 'success' where true;
select public.check_that(pg_temp.job('mhc-lola') like 'true false 0%', 'a full sync is ok');
-- Two pages of one provider, two minutes apart: each run finds its own record.
select pg_temp.fresh(), pg_temp.ran('mhc-medichecks-p1', '62 minutes'), pg_temp.ran('mhc-medichecks-p2', '60 minutes'), pg_temp.logged('mhc-medichecks-sync', '62 minutes'), pg_temp.logged('mhc-medichecks-sync', '60 minutes'),
  pg_temp.synced('medichecks', '62 minutes', 'success', 0), pg_temp.synced('medichecks', '60 minutes', 'error', 0);
select public.check_that(pg_temp.job('mhc-medichecks-p1') like 'true%' and pg_temp.job('mhc-medichecks-p2') like 'false true 1%', 'page 2 failing does not touch page 1, which may hold no listed test');
-- EDGE kept no call log until 01/2027. A run from before its first log row is
-- judged by its sync record alone; after that the log counts as well.
select pg_temp.fresh(), pg_temp.ran('mhc-edge', '1 hour'), pg_temp.synced('sports-blood-tests', '1 hour', 'success', 12);
select public.check_that(pg_temp.job('mhc-edge') like 'true%', 'EDGE is judged by its sync record alone');
select pg_temp.logged('mhc-edge-sync', '30 minutes', 401, 0, null, 'public');
select public.check_that(pg_temp.job('mhc-edge') like 'true%', 'a log row newer than the run changes nothing');
select pg_temp.logged('mhc-edge-sync', '7 hours');
select public.check_that(pg_temp.job('mhc-edge') like 'false true 1 |%The function mhc-edge-sync never finished%', 'once it keeps a log, a run without a row is a failure');
select pg_temp.logged('mhc-edge-sync', '1 hour');
select public.check_that(pg_temp.job('mhc-edge') like 'true%', 'and a run with one is ok');
-- An old price function, or the picture sync, at the same minute is not the sync.
select pg_temp.fresh(), pg_temp.ran('mhc-lola', '1 hour'), pg_temp.logged('mhc-shopify-sync', '1 hour'), pg_temp.synced('lola-health', '1 hour');
update public.scrape_runs set scraper_function = 'lola-health-scraper' where true;
select public.check_that(pg_temp.job('mhc-lola') like 'false true 1 |%left no record of its run.', 'a run of an old price function does not stand in for the sync');
update public.scrape_runs set scraper_function = 'mhc-image-sync' where true;
select public.check_that(pg_temp.job('mhc-lola') like 'false%', 'nor does the picture sync');

-- Refused calls: the log files them under "public".
select pg_temp.fresh(), pg_temp.ran('promote-provider-tests-6h', '1 hour'), pg_temp.logged('promote-provider-tests', '1 hour', 401, 0, null, 'public');
select public.check_that(pg_temp.job('promote-provider-tests-6h') like 'false true 1 |%The function promote-provider-tests refused the request.', 'a refused job says so');
update public.edge_function_logs set http_status = 403 where true;
select public.check_that(pg_temp.job('promote-provider-tests-6h') like 'false true 1 |%The function promote-provider-tests refused the request.', 'a 403 is a refusal too');
select pg_temp.logged('promote-provider-tests', '1 hour', 200, 16);
select public.check_that(pg_temp.job('promote-provider-tests-6h') like 'true%', 'a stranger''s refused call beside a good one is not the job''s');
select pg_temp.fresh(), pg_temp.ran('promote-provider-tests-6h', '1 hour'), pg_temp.logged('promote-provider-tests', '3 hours', 403, 0, null, 'public'), pg_temp.logged('promote-provider-tests', '1 hour', 500, 0, null, 'public');
select public.check_that(pg_temp.job('promote-provider-tests-6h') like 'false true 1 |%never finished%', 'a refusal at another time, or a visitor''s error, is not the cause');
select pg_temp.fresh(), pg_temp.ran('promote-provider-tests-6h', '4 minutes'), pg_temp.logged('promote-provider-tests', '4 minutes', 401, 0, null, 'public');
select public.check_that(pg_temp.job('promote-provider-tests-6h') like 'none%', 'nor is it judged while the real call may be running');

-- The link check answers at once and records its result later.
create function pg_temp.links(p_ago interval, p_status text, p_problem text default null) returns void language sql as $$
  insert into public.scrape_run_log (started_at, status, trigger_source, details) values (now() - p_ago, p_status, 'url-verification', jsonb_build_object('problem', p_problem)) $$;
select pg_temp.fresh(), pg_temp.ran('url-verification-daily', '4 minutes'), pg_temp.logged('scrape-and-verify', '4 minutes', 202, 0), pg_temp.links('4 minutes', 'running');
select public.check_that(pg_temp.job('url-verification-daily') like 'none%', 'a link check at work has no verdict');
select pg_temp.fresh(), pg_temp.ran('url-verification-daily', '9 minutes'), pg_temp.logged('scrape-and-verify', '9 minutes', 202, 0), pg_temp.links('9 minutes', 'running');
select public.check_that(pg_temp.job('url-verification-daily') like 'false true 1 |%The link check never finished.', 'a link check that never finishes is a failure');
select pg_temp.fresh(), pg_temp.ran('url-verification-daily', '33 hours'), pg_temp.ran('url-verification-daily', '9 hours'), pg_temp.logged('scrape-and-verify', '33 hours', 202, 0), pg_temp.logged('scrape-and-verify', '9 hours', 202, 0),
  pg_temp.links('33 hours', 'partial', 'x'), pg_temp.links('9 hours', 'partial', 'None of the 95 links to Lola Health could be checked.');
insert into public.scrape_run_log (started_at, status, trigger_source, details) values (now() - interval '9 hours', 'completed', 'promote-provider-tests', '{}');
select public.check_that(pg_temp.job('url-verification-daily') like 'false true 2 |%None of the 95 links to Lola Health could be checked.', 'two partial link checks in a row are down, all day long, and promotion rows are not read');
insert into public.scrape_run_log (started_at, status, trigger_source, details) values (now() - interval '1 hour', 'completed', 'url-verification', '{"scope": "randox"}');
select public.check_that(pg_temp.job('url-verification-daily') like 'false%', 'an admin''s check of one provider does not clear it');
select pg_temp.links('1 hour', 'completed');
select public.check_that(pg_temp.job('url-verification-daily') like 'true%', 'an admin''s full check does');

-- Provider blogs.
select pg_temp.fresh(), pg_temp.ran('aggregate-provider-blogs', '30 hours'), pg_temp.ran('aggregate-provider-blogs', '6 hours');
insert into public.provider_blog_posts values ('medichecks', now() - interval '5 hours 59 minutes'), ('lola-health', now() - interval '22 days');
select public.check_that(pg_temp.job('aggregate-provider-blogs') like 'true%', 'a blog run that read posts is ok');
delete from public.provider_blog_posts where true;
select public.check_that(pg_temp.job('aggregate-provider-blogs') like 'false true%It read no provider blog.', 'no blog read at all is a failure');
-- Its log row says that it started (202). The posts say that it finished.
select pg_temp.logged('blog-aggregate', '6 hours', 202, 0);
select public.check_that(pg_temp.job('aggregate-provider-blogs') like 'false true%It read no provider blog.', 'a logged start without a post is still a failure');
insert into public.provider_blog_posts values ('medichecks', now() - interval '5 hours 59 minutes');
select public.check_that(pg_temp.job('aggregate-provider-blogs') like 'true%', 'a logged start with posts is ok');
select pg_temp.fresh(), pg_temp.ran('aggregate-provider-blogs', '6 hours'), pg_temp.logged('blog-aggregate', '30 hours', 202, 0);
select public.check_that(pg_temp.job('aggregate-provider-blogs') like 'false true 1 |%The function blog-aggregate never finished%', 'posts seen that day do not hide a call that never came');

-- Feed copies.
select pg_temp.fresh(), pg_temp.ran('mhc-shopify-prefetch', '1 hour');
insert into public.mhc_feed_requests values ('a', 901, now() - interval '1 hour'), ('b', 902, now() - interval '1 hour');
insert into net._http_response (id, status_code) values (901, 200), (902, 429);
select public.check_that(pg_temp.job('mhc-shopify-prefetch') like 'false false 1 |%1 of 2 feed pages could not be read.', 'one refused feed page is counted');
update net._http_response set status_code = 429 where id = 901;
select public.check_that(pg_temp.job('mhc-shopify-prefetch') like 'false true 1 |%No feed page could be read.', 'no feed page at all is a failure');
delete from net._http_response where id in (901, 902);
update cron.job_run_details set start_time = start_time - interval '5 hours' where true;
update public.mhc_feed_requests set requested_at = requested_at - interval '5 hours' where true;
select public.check_that(pg_temp.job('mhc-shopify-prefetch') like 'none%', 'answers pg_net has purged give no verdict');
-- Two partial fetches in a row. The first can no longer be read when the second is
-- judged, so the stored state carries it.
create function pg_temp.fetch(p_bad int) returns void language sql as $$
  delete from cron.job_run_details where true; delete from public.mhc_feed_requests where true; delete from net._http_response where id in (901, 902);
  select pg_temp.ran('mhc-shopify-prefetch', '10 minutes');
  insert into public.mhc_feed_requests values ('a', 901, now() - interval '10 minutes'), ('b', 902, now() - interval '10 minutes');
  insert into net._http_response (id, status_code) values (901, 200), (902, p_bad) $$;
create function pg_temp.feed_state() returns text language sql as $$
  select status || ' ' || consecutive_failures from public.system_health_state where check_id = 'cron:mhc-shopify-prefetch' $$;
select pg_temp.fresh(), pg_temp.fetch(429);
select public.system_health_check(), public.system_health_check(), public.system_health_check();
select public.check_that(pg_temp.feed_state() = 'ok 1', 'one partial fetch, judged three times, counts once');
update public.system_health_state set failing_since = failing_since - interval '6 hours', last_run_at = last_run_at - interval '6 hours' where check_id = 'cron:mhc-shopify-prefetch';
select pg_temp.fetch(429);
select public.system_health_check();
select public.check_that(pg_temp.feed_state() = 'down 2', 'a second partial fetch in a row is down');
select public.system_health_check();
select public.check_that(pg_temp.feed_state() = 'down 2', 'and stays down');
update public.system_health_state set failing_since = failing_since - interval '6 hours', last_run_at = last_run_at - interval '6 hours' where check_id = 'cron:mhc-shopify-prefetch';
select pg_temp.fetch(200);
select public.system_health_check();
select public.check_that(pg_temp.feed_state() = 'ok 0', 'one full fetch ends it');
update public.system_health_state set alert_count = 0, failing_since = null where check_id = 'cron:mhc-shopify-prefetch';
select pg_temp.fetch(429);
select public.system_health_check();
select public.check_that(pg_temp.feed_state() = 'ok 1', 'and the next partial one is the first again');

-- The jobs of this release. Six clean-up jobs are gone, three are new, and one
-- runs once a month.
select pg_temp.fresh();
delete from cron.job where jobname in ('cleanup-csp-reports-weekly', 'cleanup-protected-call-log');
insert into public.system_health_state (check_id, label, status, last_run_at)
select 'cron:' || j, 'x', 'ok', now() - interval '20 days' from unnest(array['apply-audit-retention-weekly', 'cleanup-csp-reports-weekly', 'cleanup-cron-log-weekly',
  'cleanup-protected-call-log', 'cleanup-role-audit-log', 'cleanup-edge-function-logs-weekly']) j;
insert into cron.job (jobname, schedule, command) values
  ('apply-audit-retention-daily', '15 3 * * *', 'select public.run_logged_cleanup(''apply-audit-retention'', ''select 1'')'),
  ('cleanup-expired-recommendations-daily', '37 3 * * *', 'select public.run_logged_cleanup(''cleanup_expired_recommendations'', ''select 1'')'),
  ('ensure-yearly-partitions-monthly', '10 2 1 * *', 'select public.run_logged_cleanup(''ensure_yearly_partitions'', ''select 1'')');
select public.system_health_check();
select public.check_that((select count(*) from public.system_health_state where check_id ~ '^cron:(cleanup-(csp|cron-log|protected|role|edge)|apply-audit-retention|cleanup-expired|ensure-yearly)') = 0, 'removed jobs leave no row, and a new job that has not run yet gets none');
create function pg_temp.cleaned(p_log text, p_status text, p_error text default null) returns void language sql as $$
  insert into public.cron_run_log (job_name, started_at, status, error_message) values (p_log, now() - interval '1 hour' + interval '1 second', p_status, p_error) $$;
select pg_temp.ran('apply-audit-retention-daily', '1 hour'), pg_temp.ran('cleanup-expired-recommendations-daily', '1 hour'), pg_temp.ran('ensure-yearly-partitions-monthly', '1 hour'),
  pg_temp.cleaned('apply-audit-retention', 'success'), pg_temp.cleaned('cleanup_expired_recommendations', 'error', 'boom'), pg_temp.cleaned('ensure_yearly_partitions', 'error', 'no partition');
select public.system_health_check();
select public.check_that((select string_agg(check_id || ' ' || status, ', ' order by check_id collate "C") from public.system_health_state where check_id ~ '^cron:(apply|cleanup-expired|ensure)')
  = 'cron:apply-audit-retention-daily ok, cron:cleanup-expired-recommendations-daily down, cron:ensure-yearly-partitions-monthly down', 'each new job is judged by its own run, the monthly one too');
update cron.job_run_details set start_time = start_time - interval '37 hours' where true;
update public.system_health_state set last_run_at = last_run_at - interval '37 hours' where true;
select public.check_that(pg_temp.job('apply-audit-retention-daily') like 'false true 1 | It has not started since%', 'a new daily job that stops starting is reported');
select pg_temp.fresh();
delete from public.sent_alerts where true; delete from private.alert_email_log where true; delete from public.alert_deliveries where true;
delete from cron.job where jobname in ('apply-audit-retention-daily', 'cleanup-expired-recommendations-daily', 'ensure-yearly-partitions-monthly');
insert into cron.job (jobname, schedule, command) values ('cleanup-csp-reports-weekly', '15 3 * * 0', 'select public.run_logged_cleanup(''cleanup_csp_reports'', ''DELETE FROM public.csp_reports'');');

-- A clean-up that fails keeps its log row, sends nothing itself and is reported.
select pg_temp.fresh(), pg_temp.ran('cleanup-csp-reports-weekly', '1 second');
select public.run_logged_cleanup('cleanup_csp_reports', 'DELETE FROM public.no_such_table') is not null as ran;
select public.check_that((select status || ' ' || error_message from public.cron_run_log) = 'error relation "public.no_such_table" does not exist', 'a failed clean-up keeps its log row');
select public.check_that((select count(*) from public.scraper_alerts) = 0 and (select count(*) from public.sent_alerts) = 0, 'and sends nothing by itself');
select public.check_that(pg_temp.job('cleanup-csp-reports-weekly') like 'false true 1 |%relation "public.no_such_table" does not exist', 'the job is reported as failed');

-- The fifth refused call in 15 minutes is recorded, with its alert.
create trigger trg_detect after insert on public.protected_call_log for each row execute function public.detect_protected_call_abuse();
insert into public.protected_call_log (function_name, status, ip_address) select 'f', 'denied', '203.0.113.9' from generate_series(1, 4);
insert into public.protected_call_log (function_name, status, ip_address) values ('f', 'denied', '203.0.113.9');
select public.check_that((select count(*) from public.protected_call_log) = 5, 'the fifth refused call is logged');
select public.check_that((select count(*) from public.scraper_alerts where alert_type = 'denied_call_burst') = 1, 'and raises one burst alert');

-- Emails. Four syncs fail in one half hour: two emails, not four.
create function pg_temp.mails(p_type text) returns bigint language sql as $$ select count(*) from public.sent_alerts where body ->> 'alert_type' = p_type $$;
insert into cache.catalogue_refresh_state values (1, now()) on conflict (id) do nothing;
insert into public.os_plugin_sync_log values ('search_console', 'ok', now(), null);
create function pg_temp.all_synced() returns void language sql as $$
  insert into public.scrape_runs (provider_id, status, started_at) select distinct provider_id, 'success', now() - interval '3 hours' from public.mhc_price_sync_jobs() $$;
delete from cron.job where jobname not like 'mhc-%' and jobname <> 'system-health-check';
select pg_temp.fresh();
delete from public.sent_alerts where true; delete from private.alert_email_log where true;
select pg_temp.all_synced(), pg_temp.ran('mhc-medichecks-p1', '20 minutes', 'failed', 'ERROR: no secret'), pg_temp.ran('mhc-medichecks-p2', '18 minutes', 'failed', 'ERROR: no secret');
select public.system_health_check();
select public.check_that(pg_temp.mails('cron_failure') = 1, 'the first failures are emailed at once');
select public.check_that((select body ->> 'subject' from public.sent_alerts) = '[MHC] Scheduled job failed: Scheduled job mhc-medichecks-p1, Scheduled job mhc-medichecks-p2', 'as cron_failure, both in one email');
select pg_temp.ran('mhc-lola', '10 minutes', 'failed', 'ERROR: no secret');
select public.system_health_check();
select pg_temp.ran('mhc-edge', '1 minute', 'failed', 'ERROR: no secret');
select public.system_health_check();
select public.check_that(pg_temp.mails('cron_failure') = 1, 'failures that follow within the hour wait');
select public.check_that((select count(*) from public.system_health_state where check_id like 'cron:%' and status = 'down') = 4, 'but show as down');
select public.time_passes('61 minutes');
update cache.catalogue_refresh_state set refreshed_at = now();
select public.system_health_check();
select public.check_that(pg_temp.mails('cron_failure') = 2 and (select jsonb_array_length(body -> 'lines') from public.sent_alerts order by id desc limit 1) = 2, 'and go out together after it');
-- They recover one after the other: also grouped, and a new failure in between is not a new email.
select pg_temp.ran('mhc-medichecks-p1', '9 minutes'), pg_temp.logged('mhc-medichecks-sync', '9 minutes'), pg_temp.synced('medichecks', '9 minutes');
select public.system_health_check();
select public.check_that(pg_temp.mails('system_recovered') = 1, 'the first recovery is emailed');
select pg_temp.ran('mhc-lola', '4 minutes'), pg_temp.logged('mhc-shopify-sync', '4 minutes'), pg_temp.synced('lola-health', '4 minutes');
select public.system_health_check();
select public.check_that(pg_temp.mails('system_recovered') = 1 and (select status || alert_count from public.system_health_state where check_id = 'cron:mhc-lola') = 'ok1', 'the next one waits, its email still to come');
select pg_temp.ran('mhc-lola', '2 minutes', 'failed', 'ERROR: again');
select public.system_health_check();
select public.check_that(pg_temp.mails('cron_failure') = 2 and (select status from public.system_health_state where check_id = 'cron:mhc-lola') = 'down', 'a job that fails again before that sends no second alarm');
select public.check_that((select last_run_at from public.system_health_state where check_id = 'cron:mhc-lola') > now() - interval '3 minutes', 'the state keeps when the job last started');

-- During a deploy the older email function may take an alert and keep no record.
delete from public.alert_deliveries where true;
delete from public.system_health_state where check_id = 'alert_delivery';
select public.system_health_check();
select public.time_passes('20 minutes');
update cache.catalogue_refresh_state set refreshed_at = now();
select public.system_health_check();
select public.check_that((select count(*) from public.system_health_state where check_id = 'alert_delivery') = 0, 'no verdict on alert emails before the first record');

-- The health check cannot report that it has stopped. The other job does.
delete from public.sent_alerts where true;
delete from cron.job_run_details where true;
select pg_temp.ran('system-health-check', '12 minutes');
select public.check_that(private.alert_failed_cron_runs() = 0, 'a health check that ran 12 minutes ago is fine');
select public.time_passes('30 minutes');
select pg_temp.ran('system-health-check', '1 minute', 'failed', 'ERROR: boom');
select public.check_that(private.alert_failed_cron_runs() = 1, 'no good run for 35 minutes is emailed');
select public.check_that((select body ->> 'subject' || (body ->> 'lines') from public.sent_alerts) like '%The health check has stopped%Its last error: ERROR: boom%', 'with its last error');
select public.check_that(private.alert_failed_cron_runs() = 0, 'once a day');
select public.time_passes('25 hours');
select public.check_that(private.alert_failed_cron_runs() = 1, 'and again the next day while it lasts');
select pg_temp.ran('system-health-check', '1 minute');
select public.check_that(private.alert_failed_cron_runs() = 0, 'a good run sends nothing');
select public.check_that((select count(*) from private.cron_failure_alert_log) = 0, 'and resets the watch');
update cron.job set active = false where jobname = 'system-health-check';
select public.check_that(private.alert_failed_cron_runs() = 1, 'a switched-off health check is reported');
\echo ALL PASSED
