-- Scenarios for the figures behind Crux Control (migrations 20261229160000 to
-- 20261229160200). Raises on the first wrong answer.
create function pg_temp.as_user(p_admin boolean, p_aal text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', case when p_admin then '00000000-0000-0000-0000-000000000001'
                else '00000000-0000-0000-0000-000000000002' end,
    'aal', p_aal)::text, false);
end $$;
create function pg_temp.check_that(p_ok boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'FAIL %', p_label; end if;
  raise notice 'ok: %', p_label;
end $$;
create function pg_temp.refused(p_sql text) returns boolean
language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when insufficient_privilege then
  return true;
end $$;
insert into public.user_roles values ('00000000-0000-0000-0000-000000000001', 'admin');

-- An empty copy answers with zeros and empty lists, never an error or null.
select pg_temp.as_user(true, 'aal2');
do $$
declare h jsonb := public.admin_platform_health(); s jsonb := public.admin_soc_summary(7); l jsonb := public.admin_live_metrics();
begin
  perform pg_temp.check_that(h -> 'checks' = '[]' and (h #>> '{incidents,high}')::int = 0
    and (h ->> 'open_alerts')::int = 0 and (h #>> '{price_syncs,runs}')::int = 0
    and h #> '{price_syncs,last_started_at}' = 'null'
    and (h #>> '{catalogue,master_tests}')::int = 0, 'health on an empty copy');
  perform pg_temp.check_that((s #>> '{functions,failures}')::int = 0 and (s #>> '{incidents,high}')::int = 0
    and s -> 'latest_scan' = 'null' and s #> '{functions,kept_from}' = 'null', 'SOC summary on an empty copy');
  perform pg_temp.check_that((l ->> 'limited_requests')::int = 0, 'live metrics on an empty copy');
  perform pg_temp.check_that((select count(*) from public.admin_function_stats(24)) = 0, 'function stats on an empty copy');
end $$;

-- Biomarker gaps: each kind once, a good test and a retired test left out.
insert into public.provider_tests (id, provider_id, test_name, biomarker_count, biomarkers_list, is_active) values
  ('10000000-0000-0000-0000-000000000001', 'p', 'No list, no count', null, null, true),
  ('10000000-0000-0000-0000-000000000002', 'p', 'Empty list', 0, '[]', true),
  ('10000000-0000-0000-0000-000000000003', 'p', 'Not a list', 3, '{"a":1}', true),
  ('10000000-0000-0000-0000-000000000004', 'p', 'Placeholder', 1, '["1 Biomarker"]', true),
  ('10000000-0000-0000-0000-000000000005', 'p', 'Count differs', 5, '["Iron","Ferritin"]', true),
  ('10000000-0000-0000-0000-000000000006', 'p', 'Unknown name', 1, '["Zorbium"]', true),
  ('10000000-0000-0000-0000-000000000007', 'p', 'Good', 1, '["Iron"]', true),
  ('10000000-0000-0000-0000-000000000008', 'p', 'Retired', null, null, false);
insert into public.provider_test_biomarkers values
  ('10000000-0000-0000-0000-000000000006', null, 'Zorbium'),
  ('10000000-0000-0000-0000-000000000007', gen_random_uuid(), 'Iron');
select pg_temp.check_that(
  (select array_agg(test_name || '=' || issue order by test_name) from public.get_biomarker_validation_issues())
    = array['Count differs=count_mismatch', 'Empty list=no_list', 'No list, no count=no_list',
            'Not a list=no_list', 'Placeholder=placeholder_label', 'Unknown name=unresolved_labels'],
  'every biomarker gap is listed, with its kind');
select pg_temp.check_that(
  (select count(*) from public.get_biomarker_validation_issues())
    = (select count(*) from public.biomarker_data_quality where issue <> 'ok'),
  'the tab and the view agree');

-- Function calls: a refused scheduled call failed; a refused visitor did not.
insert into public.edge_function_logs (function_name, status, http_status, duration_ms, error_message, triggered_by, created_at) values
  ('sync', 'success', 200, 100, null, 'cron', now() - interval '3 hours'),
  ('sync', 'success', 200, 300, null, 'cron', now() - interval '2 hours'),
  ('sync', 'error', 401, 5, 'HTTP 401', 'cron', now() - interval '1 hour'),
  ('sync', 'error', null, 9, 'Error: boom', 'cron', now() - interval '30 minutes'),
  ('mail', 'success', 401, 1, null, 'public', now() - interval '20 minutes'),
  ('mail', 'success', 503, 1, null, 'public', now() - interval '10 minutes'),
  ('old', 'error', 500, 1, 'HTTP 500', 'cron', now() - interval '3 days');
insert into public.edge_function_logs (function_name, status, http_status, duration_ms, triggered_by, created_at)
select 'busy', case when n <= 1200 then 'error' else 'success' end, case when n <= 1200 then 401 else 200 end, n, 'cron', now() - interval '2 days'
from generate_series(1, 4000) n;
select pg_temp.check_that(
  (select (calls, failures, refused, p50_ms, last_failure, last_failure_caller)::text from public.admin_function_stats(24) where function_name = 'sync')
    = '(4,2,0,9,"Error: boom",cron)', 'calls, failures and the newest failure of one function');
select pg_temp.check_that(
  (select (calls, failures, refused)::text from public.admin_function_stats(24) where function_name = 'mail') = '(2,1,1)',
  'a refused visitor is not a failure and a 503 is');
select pg_temp.check_that(
  (select count(*) from public.admin_function_stats(24)) = 2 and (select count(*) from public.admin_function_stats(168)) = 4,
  'the window is respected');
select pg_temp.check_that(
  (select failures from public.admin_function_stats(168) where function_name = 'busy') = 1200,
  'counts are not cut at 1,000 rows');

insert into public.soc_incidents (source, severity, status) values
  ('edge-function', 'high', 'open'), ('csp', 'low', 'open'), ('csp', 'medium', 'acknowledged'),
  ('csp', 'critical', 'resolved'), ('csp', 'high', 'suppressed');
insert into public.scraper_alerts (severity, acknowledged, created_at) values
  ('critical', false, now() - interval '40 days'), ('warning', true, now());
insert into public.protected_call_log (status) values ('denied'), ('allowed');
insert into cron.job_run_details (jobid, status, start_time) values (1, 'failed', now() - interval '1 day'), (1, 'succeeded', now()), (1, 'failed', now() - interval '20 days');
insert into public.security_scan_snapshots (has_diff, acknowledged_at, scanned_at, total_findings, warn_count) values
  (true, null, now() - interval '60 days', 9, 9), (true, now(), now() - interval '50 days', 8, 8), (false, null, now(), 6, 6);
insert into public.system_health_state values
  ('site:a', 'Public site', 'ok', null, 1, null, now()),
  ('cron:x', 'Scheduled job x', 'down', 'HTTP 401', 2, now() - interval '2 hours', now());
insert into public.tests_master (id, is_active) values
  ('40000000-0000-0000-0000-000000000001', true), ('40000000-0000-0000-0000-000000000002', true),
  ('40000000-0000-0000-0000-000000000003', false);
-- One link in use, on the first master. Three that link nothing: a discontinued
-- one on the second master, one out of stock, and one on a master no longer active.
insert into public.provider_test_mapping (test_master_id, availability_status) values
  ('40000000-0000-0000-0000-000000000001', 'available'),
  ('40000000-0000-0000-0000-000000000001', 'available'),
  ('40000000-0000-0000-0000-000000000002', 'discontinued'),
  ('40000000-0000-0000-0000-000000000002', 'out_of_stock'),
  ('40000000-0000-0000-0000-000000000003', 'available');
insert into public.scrape_runs (provider_id, scraper_function, status, started_at) values
  ('p', 'mhc-shopify-sync', 'success', now()), ('p', 'mhc-shopify-sync', 'partial', now()),
  ('q', 'mhc-lml-scrape', 'error', now()), ('q', 'mhc-lml-scrape', 'error', now() - interval '2 days'),
  ('all-providers', 'refresh-trustpilot-ratings', 'partial', now());
do $$
declare s jsonb := public.admin_soc_summary(7); h jsonb := public.admin_platform_health();
begin
  perform pg_temp.check_that((s #>> '{functions,failures}')::int = 1204 and (s #>> '{functions,refused}')::int = 1
    and (s #>> '{functions,calls}')::int = 4007, 'the week''s function failures are counted in full');
  perform pg_temp.check_that((s -> 'incidents') = '{"critical":0,"high":1,"medium":1,"low":1,"acknowledged":1}',
    'only open and acknowledged incidents count');
  perform pg_temp.check_that((s #>> '{cron,not_started}')::int = 1 and (s #>> '{cron,runs}')::int = 2
    and (s #>> '{cron,failing_now}')::int = 1, 'job runs in the window, and the jobs that do not do their work');
  perform pg_temp.check_that((s #>> '{security_scans,unreviewed_changes}')::int = 1 and (s #>> '{security_scans,total}')::int = 1
    and (s #>> '{latest_scan,total}')::int = 6, 'an unreviewed change counts however old it is, and the findings are the latest scan''s');
  perform pg_temp.check_that((s #>> '{functions,kept_from}')::timestamptz < now() - interval '2 days', 'the summary says how far back the call log goes');
  perform pg_temp.check_that((s #>> '{scraper_alerts,open}')::int = 1 and (s #>> '{scraper_alerts,raised}')::int = 1, 'an old open alert still counts as open');
  perform pg_temp.check_that((h -> 'incidents') = '{"critical":0,"low":1,"high":1,"medium":1}' and (h ->> 'open_alerts')::int = 1,
    'Platform health sees open incidents and alerts');
  perform pg_temp.check_that(jsonb_array_length(h -> 'checks') = 2 and h #>> '{checks,0,check_id}' = 'cron:x'
    and h #>> '{checks,0,detail}' = 'HTTP 401' and (h #>> '{checks,1,consecutive_failures}')::int = 1,
    'and every check, with its reason and its misses');
  perform pg_temp.check_that((h #>> '{price_syncs,runs}')::int = 3 and (h #>> '{price_syncs,failed}')::int = 1
    and (h #>> '{price_syncs,partial}')::int = 1, 'price syncs of the last day, ratings runs left out');
  perform pg_temp.check_that((h #>> '{catalogue,master_tests}')::int = 2
    and (h #>> '{catalogue,listed_tests}')::int = (select count(*) from public.provider_tests where is_active), 'the size of the catalogue');
  perform pg_temp.check_that((h #>> '{catalogue,provider_links}')::int = 3,
    'links in use are counted, discontinued and out of stock ones are not');
  perform pg_temp.check_that((h #>> '{catalogue,master_tests_linked}')::int = 1,
    'a master test counts as linked once, and only an active one with a link in use');
end $$;

insert into public.api_rate_limits (endpoint, client_key, request_count, window_start) values
  ('a', 'x', 3, now() - interval '5 minutes'), ('b', 'x', 2, now()), ('a', 'y', 9, now() - interval '2 hours');
insert into public.affiliate_clicks (traffic_flag) values (null), ('bot');
-- A page sweep in the last hour: twelve clicks on one page inside a minute.
-- The Clicks section leaves them out, so Live metrics does too (20270102132601).
insert into public.affiliate_clicks (source_page, clicked_at)
select '/provider/swept', now() - interval '20 minutes' + n * interval '5 seconds' from generate_series(0, 11) n;
-- Nine clicks on another page inside a minute stay: a sweep starts at ten.
insert into public.affiliate_clicks (source_page, clicked_at)
select '/tests/thyroid', now() - interval '30 minutes' + n * interval '6 seconds' from generate_series(0, 8) n;
-- Ten clicks over exactly 120 seconds are a sweep, and over 121 they are not.
insert into public.affiliate_clicks (source_page, clicked_at)
select v.page, now() - interval '40 minutes' + n * v.length / 9
from (values ('/ten-in-120', interval '120 seconds'), ('/ten-in-121', interval '121 seconds')) v(page, length), generate_series(0, 9) n;
-- Outside the hour.
insert into public.affiliate_clicks (source_page, clicked_at) values ('/compare', now() - interval '61 minutes');
do $$
declare l jsonb := public.admin_live_metrics();
begin
  perform pg_temp.check_that((l ->> 'provider_clicks')::int = 20,
    'provider clicks of the last hour leave out a page sweep of up to 120 seconds and a click marked on arrival, got ' || (l ->> 'provider_clicks'));
  perform pg_temp.check_that((l ->> 'limited_requests')::int = 5 and (l ->> 'limited_callers')::int = 1
    and (l ->> 'function_failures')::int = 2
    and (l ->> 'function_refusals')::int = 1, 'the last hour');
  perform pg_temp.check_that((public.admin_soc_summary(7) #>> '{rate_limits,requests}')::int = 5, 'rate limit counters cover the last hour only');
end $$;

-- Prices: changes are recorded once, in full, for any provider.
select pg_temp.check_that(
  (select array_agg(old_price || '>' || new_price order by changed_at) from public.provider_price_changes
   where provider_test_id = '30000000-0000-0000-0000-000000000001') = array['30>25', '25>30'],
  'the backfill takes each change from the history once');
select pg_temp.check_that(
  (select array_agg(old_price || '>' || new_price || ' at ' || to_char(changed_at at time zone 'UTC', 'DD HH24:MI')) from public.provider_price_changes
   where provider_test_id = '30000000-0000-0000-0000-000000000002') = array['209>178 at 04 17:22'],
  'a price that flips within a day counts once, and not at all when the day ends where it began');
select pg_temp.check_that(
  (select array_agg(old_price || '>' || new_price) from public.provider_price_changes
   where provider_test_id = '30000000-0000-0000-0000-000000000003') = array['50>40'],
  'a history that starts with a change keeps it');
select pg_temp.check_that(
  (select count(*) from pg_constraint where conrelid = 'public.provider_price_changes'::regclass and contype = 'f') = 1,
  'a price change is tied to its test, once, after two runs of the migration');
insert into public.provider_tests (id, provider_id, test_name, price) values ('20000000-0000-0000-0000-000000000001', 'randox', 'New test', null);
update public.provider_tests set price = 50 where id = '20000000-0000-0000-0000-000000000001';
update public.provider_tests set price = 50 where id = '20000000-0000-0000-0000-000000000001';
update public.provider_tests set price = 45, test_name = 'Renamed' where id = '20000000-0000-0000-0000-000000000001';
update public.provider_tests set price = null where id = '20000000-0000-0000-0000-000000000001';
select pg_temp.check_that(
  (select array_agg((provider_id, test_name, old_price, new_price)::text) from public.provider_price_changes where provider_test_id = '20000000-0000-0000-0000-000000000001')
    = array['(randox,Renamed,50,45)'], 'one row for a real change, none for a repeat, a first price or a cleared one');
alter table public.provider_price_changes rename to moved_away;
update public.provider_tests set price = 60 where id = '20000000-0000-0000-0000-000000000001';
update public.provider_tests set price = 61 where id = '20000000-0000-0000-0000-000000000001';
select pg_temp.check_that((select price from public.provider_tests where id = '20000000-0000-0000-0000-000000000001') = 61,
  'a price is still saved when the change cannot be recorded');
alter table public.moved_away rename to provider_price_changes;
-- Syncs write as a role that may not call the trigger function itself.
do $$ begin create role sync_writer nologin; exception when duplicate_object then null; end $$;
grant usage on schema public to sync_writer;
grant select, update on public.provider_tests to sync_writer;
set role sync_writer;
update public.provider_tests set price = 62 where id = '20000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.check_that(
  not has_function_privilege('sync_writer', 'public.record_provider_price_change()', 'EXECUTE')
  and (select count(*) from public.provider_price_changes
       where provider_test_id = '20000000-0000-0000-0000-000000000001' and old_price = 61 and new_price = 62) = 1,
  'a writer that may not call the trigger function still has its change recorded');
drop owned by sync_writer;
drop role sync_writer;

-- Who may read what, as the browser role.
set role authenticated;
select pg_temp.as_user(true, 'aal2');
select pg_temp.check_that((select count(*) from public.provider_price_changes) = 6, 'a two-step admin reads price changes');
select pg_temp.check_that(not has_table_privilege('authenticated', 'public.provider_price_changes', 'INSERT, UPDATE, DELETE, TRUNCATE'), 'nobody signed in can write them');
do $$
declare
  f text;
  who record;
begin
  for who in select * from (values (true, 'aal1', 'an admin without two-step sign-in'), (false, 'aal2', 'a user who is not an admin')) v(admin, aal, label) loop
    perform pg_temp.as_user(who.admin, who.aal);
    foreach f in array array['admin_platform_health()', 'admin_function_stats(24)', 'admin_soc_summary(7)', 'admin_live_metrics()', 'get_biomarker_validation_issues()'] loop
      perform pg_temp.check_that(pg_temp.refused('select * from public.' || f), f || ' refuses ' || who.label);
    end loop;
    perform pg_temp.check_that((select count(*) from public.provider_price_changes) = 0, 'price changes are hidden from ' || who.label);
  end loop;
end $$;
reset role;
set role anon;
select pg_temp.check_that(
  not has_function_privilege('anon', 'public.admin_platform_health()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.admin_function_stats(integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.admin_soc_summary(integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.admin_live_metrics()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.get_biomarker_validation_issues()', 'EXECUTE')
  and not has_table_privilege('anon', 'public.provider_price_changes', 'SELECT'), 'visitors can call and read none of it');
reset role;
-- mcp_price_movements() (20270102132525): one change leaves one history row, so
-- it reads the recorded changes.
delete from public.provider_price_changes;
insert into public.provider_tests (id, provider_id, test_name)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid, 'randox', 'Movement ' || n from generate_series(1, 5) n;
insert into public.provider_price_changes (provider_test_id, provider_id, test_name, old_price, new_price, changed_at)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid, p, t, a, b, now() - ago
from (values
  (1, 'goodbody-clinic', 'Up once', 100, 120, interval '3 days'),
  (2, 'medichecks', 'Down, then up a little', 80, 60, interval '20 days'),
  (2, 'medichecks', 'Down, then up a little', 60, 64, interval '10 days'),
  (3, 'medichecks', 'There and back', 50, 40, interval '9 days'),
  (3, 'medichecks', 'There and back', 40, 50, interval '8 days'),
  (4, 'randox', 'Long ago', 10, 20, interval '40 days'),
  (5, 'randox', 'From nothing', 0, 20, interval '1 day')) v(n, p, t, a, b, ago);
select pg_temp.as_user(true, 'aal2');
create function pg_temp.moves(p jsonb) returns text[] language sql as $$
  select array_agg(format('%s %s>%s %s%%', x ->> 'test_name', x ->> 'from_price', x ->> 'to_price', coalesce(x ->> 'change_percentage', '?')) order by ord)
  from jsonb_array_elements(p -> 'movements') with ordinality e(x, ord)
$$;
select pg_temp.check_that(pg_temp.moves(public.mcp_price_movements(30)) =
  array['Up once 100>120 20.00%', 'From nothing 0>20 ?%', 'Down, then up a little 80>64 -20.00%'], 'price movements run from the first change to the last, for every provider');
select pg_temp.check_that((public.mcp_price_movements(30, 'medichecks') ->> 'movements_total')::int = 1
  and pg_temp.moves(public.mcp_price_movements(30, null, 'down')) = array['Down, then up a little 80>64 -20.00%']
  and (public.mcp_price_movements(60, null, 'up', 50) ->> 'movements_total')::int = 1
  and jsonb_array_length(public.mcp_price_movements(30, null, 'any', 0, 1) -> 'movements') = 1, 'they are filtered by provider, direction, size and number');
-- The older log beside it keeps its own window and provider.
insert into public.price_history (test_id, provider, old_price, new_price, changed_at) values
  ('log-1', 'Medichecks', 10, 12, now() - interval '2 days'),
  ('log-2', 'Randox', 10, 8, now() - interval '3 days'),
  ('log-3', 'Medichecks', 10, 14, now() - interval '40 days');
select pg_temp.check_that((public.mcp_price_movements(30) ->> 'price_history_total')::int = 2
  and public.mcp_price_movements(30, 'medichecks') #>> '{price_history_log,0,test_id}' = 'log-1'
  and (public.mcp_price_movements(30, 'medichecks') ->> 'price_history_total')::int = 1, 'the older price log is read for the same days and provider');
do $$ begin
  perform pg_temp.as_user(false, 'aal2');
  perform public.mcp_price_movements(30);
  raise exception 'FAIL: a user who is not an admin reads price movements';
exception when insufficient_privilege then raise notice 'ok: only an admin reads price movements';
end $$;
select pg_temp.check_that(not has_function_privilege('anon', 'public.mcp_price_movements(integer, text, text, numeric, integer)', 'EXECUTE'), 'visitors cannot call it');
do $$ begin raise notice 'ALL PASSED'; end $$;
