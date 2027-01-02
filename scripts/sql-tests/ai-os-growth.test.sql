-- Assertions for the growth migrations 20270102174326 onwards: click limits,
-- the affiliate rate, audit rows and sync bookkeeping. Everything runs in one
-- transaction that is rolled back, so now() stands still and nothing is left.
-- Run with scripts/sql-tests/run-ai-os.sh.
\set ON_ERROR_STOP 1
\pset pager off

-- ---------- helpers ----------
create function pg_temp.eq(label text, got anyelement, want anyelement) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got %, want %', label, got, want;
  end if;
  raise notice 'ok  %', label;
end $$;

create function pg_temp.expect_error(label text, p_sql text, p_state text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FAIL %: no error raised', label;
exception when others then
  if sqlstate <> p_state then
    raise exception 'FAIL %: sqlstate % (%), want %', label, sqlstate, sqlerrm, p_state;
  end if;
  raise notice 'ok  % (% %)', label, sqlstate, sqlerrm;
end $$;

create function pg_temp.as_user(p_sub uuid, p_aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_sub, 'aal', p_aal, 'role', 'authenticated')::text, false);
  perform set_config('request.jwt.claim.sub', p_sub::text, false);
end $$;
grant execute on all functions in schema pg_temp to public;

begin;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.user_roles values ('00000000-0000-0000-0000-00000000000a', 'admin'), ('00000000-0000-0000-0000-00000000000b', 'user');

-- ---------- click limits (cc-growth-1, cc-growth-4) ----------
insert into public.affiliate_click_rate_limits values (repeat('9', 64), now() - interval '2 hours', 5);
set role service_role;
create temp table one as
  select n, public.affiliate_click_admit(repeat('a', 64), 20, 200, 600) as d
  from generate_series(1, 203) n;
select pg_temp.eq('clicks 1 to 20 are ordinary', (select count(*) from one where n <= 20 and d = 'ok'), 20::bigint);
select pg_temp.eq('clicks 21 to 200 are burst', (select count(*) from one where n between 21 and 200 and d = 'burst'), 180::bigint);
select pg_temp.eq('clicks past 200 are refused', (select count(*) from one where n > 200 and d = 'address_cap'), 3::bigint);
select pg_temp.eq('another address is not affected', public.affiliate_click_admit(repeat('b', 64), 20, 200, 600), 'ok');
select pg_temp.eq('refused clicks do not use the hourly budget',
  (select request_count from public.api_rate_limits where endpoint = 'affiliate-click'), 201);
-- 399 more recorded clicks from many addresses reach 600.
create temp table many as
  select n, public.affiliate_click_admit(lpad(n::text, 64, '0'), 20, 200, 600) as d
  from generate_series(1, 401) n;
select pg_temp.eq('click 600 of the hour is recorded', (select d from many where n = 399), 'ok');
select pg_temp.eq('clicks past 600 are refused', (select count(*) from many where n > 399 and d = 'hourly_cap'), 2::bigint);
select pg_temp.eq('old address hashes are deleted on each call',
  (select count(*) from public.affiliate_click_rate_limits where window_start < now() - interval '1 hour'), 0::bigint);
select pg_temp.expect_error('a raw address is refused', $q$select public.affiliate_click_admit('203.0.113.9', 20, 200, 600)$q$, '22023');
select pg_temp.expect_error('missing limits are refused', $q$select public.affiliate_click_admit(repeat('a', 64), null, 200, 600)$q$, '22023');
reset role;

set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
create temp table lim as
  select public.os_clicks_summary(now() - interval '1 day', now() + interval '1 second')->'not_recorded' as j;
select pg_temp.eq('summary counts the refused clicks', (j->>'clicks')::int, 5) from lim;
select pg_temp.eq('summary lists both caps', (j->>'times_total')::int, 2) from lim;
select pg_temp.eq('summary says when', (j->'times'->0->>'ended_at')::timestamptz, now()) from lim;
select pg_temp.eq('an earlier window shows none',
  public.os_clicks_summary(now() - interval '9 days', now() - interval '2 days')->'not_recorded',
  '{"clicks": 0, "times": [], "times_total": 0}'::jsonb);
select pg_temp.expect_error('the browser cannot call the counter', $q$select public.affiliate_click_admit(repeat('a', 64), 20, 200, 600)$q$, '42501');
select pg_temp.expect_error('the browser cannot write cap rows', $q$insert into public.affiliate_click_cap_hits (cap, window_start) values ('hourly', now())$q$, '42501');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'aal2');
select pg_temp.eq('a member sees no cap rows', (select count(*) from public.affiliate_click_cap_hits), 0::bigint);
reset role;

insert into public.affiliate_clicks (click_id, clicked_at, provider_id, source_page, placement, destination_host, traffic_flag)
values (gen_random_uuid(), '2026-05-20 10:00Z', 'medichecks', '/made-up', 'card', 'medichecks.com', 'offsite');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
select pg_temp.eq('an offsite click is recorded and not qualified',
  (select (j->'totals'->>'raw') || '/' || (j->'totals'->>'qualified') || '/' || (j->'totals'->'excluded_by_reason'->>'offsite')
     from public.os_clicks_summary('2026-05-19Z', '2026-05-21Z') j), '1/0/1');
reset role;

-- ---------- plugin sync claims (cc-growth-8, cc-growth-9) ----------
set role service_role;
create temp table c1 as select * from public.os_begin_plugin_sync('site_status', 'manual', 120, 60);
select pg_temp.eq('first claim opens a running row',
  (select l.status || '/' || l.trigger from public.os_plugin_sync_log l join c1 on c1.log_id = l.id), 'running/manual');
select pg_temp.eq('a second manual sync is refused while it runs',
  (select refused from public.os_begin_plugin_sync('site_status', 'manual', 120, 60)), 'running');
select pg_temp.eq('so is the hourly one',
  (select refused from public.os_begin_plugin_sync('site_status', 'cron', 120, 60)), 'running');
select pg_temp.eq('another plugin is free',
  (select refused from public.os_begin_plugin_sync('ga4', 'manual', 120, 60)), null::text);
update public.os_plugin_sync_log l set status = 'ok', finished_at = now() from c1 where c1.log_id = l.id;
select pg_temp.eq('a manual sync waits a minute after the last one began',
  (select refused || case when wait_seconds between 1 and 60 then ' ok' else ' bad' end
     from public.os_begin_plugin_sync('site_status', 'manual', 120, 60)), 'too_soon ok');
create temp table c2 as select * from public.os_begin_plugin_sync('site_status', 'cron', 120, 60);
select pg_temp.eq('the hourly sync does not wait', (select log_id is not null from c2), true);
-- The function was stopped: its row stays open past the limit.
update public.os_plugin_sync_log l set started_at = now() - interval '3 minutes' from c2 where c2.log_id = l.id;
select pg_temp.eq('an abandoned run does not block the next',
  (select refused from public.os_begin_plugin_sync('site_status', 'cron', 120, 60)), null::text);
select pg_temp.eq('and is closed as an error',
  (select l.status || ': ' || l.message from public.os_plugin_sync_log l join c2 on c2.log_id = l.id),
  'error: The sync stopped before it finished.');
select pg_temp.expect_error('a test cannot claim a sync', $q$select * from public.os_begin_plugin_sync('ga4', 'test', 120, 60)$q$, '22023');
reset role;

insert into public.os_plugin_sync_log (plugin_id, trigger, status, started_at) values
  ('search_console', 'test', 'ok', now() - interval '60 days'),
  ('search_console', 'test', 'error', now() - interval '70 days'),
  ('search_console', 'cron', 'error', now() - interval '5 hours'),
  ('search_console', 'cron', 'ok', now() - interval '2 hours'),
  ('search_console', 'manual', 'ok', now() - interval '3 hours');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
select pg_temp.eq('last runs: one sync and one test, however old',
  (select string_agg(trigger || '/' || status, ',' order by trigger) from public.os_plugin_last_runs() where plugin_id = 'search_console'), 'cron/ok,test/ok');
select pg_temp.eq('a visitor cannot ask for the runs, and has no right on the cap rows',
  has_function_privilege('anon', 'public.os_plugin_last_runs()', 'execute')
  or has_table_privilege('anon', 'public.affiliate_click_cap_hits', 'select, truncate, references, trigger'), false);
select pg_temp.expect_error('the browser cannot claim a sync', $q$select * from public.os_begin_plugin_sync('ga4', 'cron', 120, 60)$q$, '42501');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'aal2');
select pg_temp.eq('a member sees no runs', (select count(*) from public.os_plugin_last_runs()), 0::bigint);
reset role;

-- ---------- change log (cc-growth-10) ----------
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
insert into public.os_plugin_settings (plugin_id, config) values ('search_console', '{"site_url":"https://a.test/"}');
insert into public.os_plugin_settings (plugin_id, enabled, config) values ('search_console', false, '{"site_url":"https://a.test/"}')
  on conflict (plugin_id) do update set enabled = excluded.enabled, config = excluded.config;
-- Saving the same values again is not a change.
update public.os_plugin_settings set enabled = false where plugin_id = 'search_console';
select public.import_affiliate_conversions('[
  {"provider_id":"medichecks","network_reference":"L1","converted_at":"2026-10-05T11:00:00Z","commission_gbp":"4"},
  {"provider_id":"randox","network_reference":"L2","converted_at":"2026-10-05T11:00:00Z"}]');
select public.import_affiliate_conversions('[
  {"provider_id":"medichecks","network_reference":"L1","status":"confirmed","converted_at":"2026-10-05T11:00:00Z","commission_gbp":"4"}]');
select public.import_affiliate_conversions('[]');
select public.os_set_plugin_secret('ga4', 'TEST_KEY', 'value-123456');
reset role;
select pg_temp.eq('each settings change has one row',
  (select string_agg(action, ',' order by action) from public.admin_activity_log where resource_type = 'os_plugin' and resource_id = 'search_console'),
  'os_plugin_settings_saved,os_plugin_turned_off');
select pg_temp.eq('with who did it, and the value before',
  (select admin_user_id || ' ' || (old_value->>'enabled') from public.admin_activity_log where action = 'os_plugin_turned_off'),
  '00000000-0000-0000-0000-00000000000a true');
select pg_temp.eq('an import says how many rows for whom',
  (select new_value from public.admin_activity_log where action = 'conversions_added'),
  '{"rows": 2, "by_provider": {"randox": 1, "medichecks": 1}}'::jsonb);
select pg_temp.eq('a second import of a row is an update, an empty one is nothing',
  (select string_agg(action || ' ' || resource_name, ',' order by action) from public.admin_activity_log where resource_type = 'affiliate_conversions'),
  'conversions_added 2 conversions,conversions_updated 1 conversion');
select pg_temp.eq('a credential change is logged without its value',
  (select count(*) from public.admin_activity_log where action = 'os_plugin_secret_set' and new_value = '{"key": "TEST_KEY"}'), 1::bigint);
select pg_temp.eq('no credential value anywhere', (select count(*) from public.admin_activity_log a where a::text like '%123456%'), 0::bigint);
-- Click retention empties click_id on old conversions: not an admin's change.
insert into public.affiliate_clicks (click_id, clicked_at, provider_id, source_page, placement, destination_host)
values ('2a000000-0000-4000-8000-000000000001', '2024-01-01Z', 'medichecks', '/compare', 'card', 'medichecks.com');
update public.affiliate_conversions set click_id = '2a000000-0000-4000-8000-000000000001' where network_reference = 'L1';
delete from public.affiliate_clicks where click_id = '2a000000-0000-4000-8000-000000000001';
select pg_temp.eq('click retention leaves no row',
  (select count(*) from public.admin_activity_log where action = 'conversions_updated'), 2::bigint);

-- ---------- a status report without amounts ----------
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
select public.import_affiliate_conversions('[
  {"provider_id":"randox","network_reference":"K1","converted_at":"2026-10-05T11:00:00Z","commission_gbp":"4.20","order_value_gbp":"42"}]');
select public.import_affiliate_conversions('[
  {"provider_id":"randox","network_reference":"K1","status":"confirmed","converted_at":"2026-10-05T11:00:00Z","commission_gbp":null}]');
select pg_temp.eq('an amount the file leaves out keeps the one held',
  (select status || ' ' || commission_gbp || ' ' || order_value_gbp from public.affiliate_conversions where network_reference = 'K1'), 'confirmed 4.20 42.00');
select public.import_affiliate_conversions('[
  {"provider_id":"randox","network_reference":"K1","status":"confirmed","converted_at":"2026-10-05T11:00:00Z","commission_gbp":0}]');
select pg_temp.eq('an amount of 0 is an amount',
  (select commission_gbp from public.affiliate_conversions where network_reference = 'K1'), 0::numeric);
-- One file that lists the sale and then its new status.
select public.import_affiliate_conversions('[
  {"provider_id":"randox","network_reference":"K2","converted_at":"2026-10-05T11:00:00Z","commission_gbp":"4.20","order_value_gbp":"42"},
  {"provider_id":"randox","network_reference":"K2","status":"confirmed","converted_at":"2026-10-06T11:00:00Z"},
  {"provider_id":"randox","network_reference":"K3","converted_at":"2026-10-05T11:00:00Z","commission_gbp":"4.20"},
  {"provider_id":"randox","network_reference":"K3","status":"reversed","converted_at":"2026-10-06T11:00:00Z","commission_gbp":0}]');
select pg_temp.eq('so does an amount in another row of the same file',
  (select string_agg(status || ' ' || commission_gbp || ' ' || coalesce(order_value_gbp::text, '-'), ', ' order by network_reference) from public.affiliate_conversions where network_reference in ('K2', 'K3')), 'confirmed 4.20 42.00, reversed 0.00 -');
-- A file with no status column, for sales already settled and one that is new.
select public.import_affiliate_conversions('[
  {"provider_id":"randox","network_reference":"K2","status":null,"converted_at":"2026-10-06T11:00:00Z","commission_gbp":"4.50"},
  {"provider_id":"randox","network_reference":"K3","status":"","converted_at":"2026-10-06T11:00:00Z"},
  {"provider_id":"randox","network_reference":"K4","converted_at":"2026-10-06T11:00:00Z"},
  {"provider_id":"randox","network_reference":"K5","status":"confirmed","converted_at":"2026-10-05T11:00:00Z"},
  {"provider_id":"randox","network_reference":"K5","converted_at":"2026-10-06T11:00:00Z"}]');
select pg_temp.eq('a status the file leaves out keeps the one held',
  (select string_agg(network_reference || ' ' || status, ', ' order by network_reference) from public.affiliate_conversions where network_reference in ('K2', 'K3', 'K4', 'K5')),
  'K2 confirmed, K3 reversed, K4 pending, K5 confirmed');
-- A reversal sent as a row of its own, with a negative amount.
create function pg_temp.held(p_like text) returns text language sql as $$
  select string_agg(concat_ws(' ', network_reference, status, commission_gbp, order_value_gbp), ', ' order by network_reference)
  from public.affiliate_conversions where network_reference like p_like $$;
select public.import_affiliate_conversions('[
  {"provider_id":"randox","network_reference":"N1","status":"confirmed","converted_at":"2026-10-05T11:00:00Z","commission_gbp":"10","order_value_gbp":"100"},
  {"provider_id":"randox","network_reference":"N2","status":"confirmed","converted_at":"2026-10-05T11:00:00Z","commission_gbp":"8"}]');
select pg_temp.eq('a negative row reverses the sale held, one under another reference is named',
  public.import_affiliate_conversions('[
  {"provider_id":"randox","network_reference":"N1","status":"confirmed","converted_at":"2026-10-07T11:00:00Z","commission_gbp":"-2"},
  {"provider_id":"randox","network_reference":"N2-R","status":null,"converted_at":"2026-10-07T11:00:00Z","commission_gbp":"-8"}]')->'reversals_alone',
  '["N2-R"]'::jsonb);
select pg_temp.eq('the sale keeps its amounts, and no negative amount is stored',
  pg_temp.held('N%'), 'N1 reversed 10.00 100.00, N2 confirmed 8.00, N2-R reversed 8.00');
select pg_temp.eq('sale and reversal in one file, in either order and with one date, are one reversed sale',
  public.import_affiliate_conversions('[
  {"provider_id":"randox","network_reference":"M1","status":"confirmed","converted_at":"2026-10-07T11:00:00Z","commission_gbp":"5"},
  {"provider_id":"randox","network_reference":"M1","status":"pending","converted_at":"2026-10-06T11:00:00Z","commission_gbp":"-5"},
  {"provider_id":"randox","network_reference":"M2","status":"reversed","converted_at":"2026-10-07T11:00:00Z"},
  {"provider_id":"randox","network_reference":"M2","status":"confirmed","converted_at":"2026-10-07T11:00:00Z","commission_gbp":"6"},
  {"provider_id":"randox","network_reference":"M3","status":"reversed","converted_at":"2026-10-07T11:00:00Z","commission_gbp":"7","sale_in_file":true},
  {"provider_id":"randox","network_reference":"M4","status":"reversed","converted_at":"2026-10-07T11:00:00Z","commission_gbp":"7"}]')->'reversals_alone',
  '["M4"]'::jsonb);
select pg_temp.eq('with the amount of the sale', pg_temp.held('M%'),
  'M1 reversed 5.00, M2 reversed 6.00, M3 reversed 7.00, M4 reversed 7.00');
select pg_temp.eq('no negative row lowers a total or counts as a conversion',
  (select (j->>'conversions') || ' ' || (j->>'commission_gbp')
   from (select public.affiliate_performance('2026-10-07T00:00:00Z', '2026-10-08T00:00:00Z')->'totals' as j) t), '0 0.00');
select pg_temp.eq('an import of nothing names nothing', public.import_affiliate_conversions('[]')->'reversals_alone', '[]'::jsonb);
reset role;
-- The click of a sale is never lost to a file without one, in the next file or in the same one.
insert into public.affiliate_clicks (click_id, provider_id, source_page, placement, destination_host) values
  ('abcdef00-0000-4000-8000-0000000000c1', 'randox', '/', 'card', 'randoxhealth.com');
set role authenticated;
select pg_temp.eq('a row without a reference is left out, and the click is found',
  public.import_affiliate_conversions('[
  {"click_id":"ABCDEF00-0000-4000-8000-0000000000C1","provider_id":"randox","network_reference":"K6","status":"Pending","converted_at":"2026-10-05T11:00:00Z"},
  {"provider_id":"randox","network_reference":"K6","status":"","converted_at":"2026-10-06T11:00:00Z"},
  {"provider_id":"randox","network_reference":" ","converted_at":"2026-10-05T11:00:00Z"}]'),
  '{"imported": 1, "matched": 1, "unmatched": 0, "reversals_alone": []}'::jsonb);
select public.import_affiliate_conversions('[
  {"provider_id":"randox","network_reference":"K6","status":"CONFIRMED","converted_at":"2026-10-07T11:00:00Z"}]');
select pg_temp.eq('a click the file leaves out keeps the one held',
  (select click_id || ' ' || status || ' ' || (converted_at at time zone 'UTC')::date from public.affiliate_conversions where network_reference = 'K6'),
  'abcdef00-0000-4000-8000-0000000000c1 confirmed 2026-10-07');
reset role;
select pg_temp.eq('a visitor cannot call the import',
  has_function_privilege('anon', 'public.import_affiliate_conversions(jsonb)', 'execute')
  or not has_function_privilege('authenticated', 'public.import_affiliate_conversions(jsonb)', 'execute'), false);

-- ---------- affiliate conversion rate (cc-growth-11) ----------
insert into public.affiliate_clicks (click_id, clicked_at, provider_id, source_page, placement, destination_host, traffic_flag) values
  ('3a000000-0000-4000-8000-000000000001', '2026-05-10 10:00Z', 'medichecks', '/a', 'card', 'medichecks.com', null),
  ('3a000000-0000-4000-8000-000000000002', '2026-05-10 11:00Z', 'medichecks', '/a', 'card', 'medichecks.com', null),
  ('3a000000-0000-4000-8000-000000000003', '2026-05-10 12:00Z', 'medichecks', '/a', 'card', 'medichecks.com', 'bot'),
  ('3a000000-0000-4000-8000-000000000004', '2026-04-01 12:00Z', 'medichecks', '/a', 'card', 'medichecks.com', null);
insert into public.affiliate_conversions (provider_id, network_reference, status, converted_at, click_id) values
  ('medichecks', 'RATE-1', 'confirmed', '2026-05-11Z', '3a000000-0000-4000-8000-000000000001'),
  ('medichecks', 'RATE-2', 'pending',   '2026-05-12Z', '3a000000-0000-4000-8000-000000000001'),
  ('medichecks', 'RATE-3', 'confirmed', '2026-05-12Z', '3a000000-0000-4000-8000-000000000003'),
  ('medichecks', 'RATE-4', 'confirmed', '2026-05-12Z', '3a000000-0000-4000-8000-000000000004'),
  ('medichecks', 'RATE-5', 'reversed',  '2026-05-12Z', '3a000000-0000-4000-8000-000000000002'),
  ('medichecks', 'RATE-6', 'confirmed', '2026-05-12Z', null);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
create temp table perf as select public.affiliate_performance('2026-05-01Z', '2026-06-01Z') as j;
select pg_temp.eq('five conversions count', (j->'totals'->>'conversions')::int, 5) from perf;
select pg_temp.eq('the rate counts the one qualified click that converted', (j->'totals'->>'conversion_rate')::numeric, 0.5) from perf;
select pg_temp.eq('and so does the provider row', (j->'by_provider'->0->>'conversion_rate')::numeric, 0.5) from perf;
select pg_temp.eq('one conversion has no known click',
  (select (p->>'conversions')::int from perf, jsonb_array_elements(j->'by_placement') p where p->>'placement' = 'unattributed'), 1);
select pg_temp.eq('no clicks gives no rate',
  public.affiliate_performance('2026-05-01Z', '2026-06-01Z', 'randox')->'totals'->'conversion_rate', 'null'::jsonb);
select pg_temp.expect_error('affiliate range reversed', $q$select public.affiliate_performance('2026-06-01Z', '2026-05-01Z')$q$, '22023');
select pg_temp.expect_error('affiliate range empty', $q$select public.affiliate_performance(null, '2026-05-01Z')$q$, '22023');
reset role;

rollback;
do $$ begin raise notice 'ALL TESTS PASSED'; end $$;
