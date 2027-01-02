-- Scenario checks for the rules of migration 20270102174356, each one: silent
-- without evidence, down, reminder or not, and works again.
-- Run with scripts/sql-tests/run-system-health.sh.
\set ON_ERROR_STOP 1

create function pg_temp.mails() returns bigint language sql as $$ select count(*) from public.sent_alerts $$;
create function pg_temp.st(p_id text) returns text language sql as $$
  select coalesce((select status || ' ' || consecutive_failures from public.system_health_state where check_id = p_id), 'no row') $$;
create function pg_temp.why(p_id text) returns text language sql as $$ select detail from public.system_health_state where check_id = p_id $$;
create function pg_temp.last_mail() returns text language sql as $$ select body ->> 'subject' from public.sent_alerts order by id desc limit 1 $$;
-- Answers the pending probes. The sitemap names its tests only once it has before.
create function pg_temp.answers() returns void language sql as $$
  insert into net._http_response (id, status_code, headers, content)
  select r.id, 200, '{"x-mhc-sitemap-tests": "1000"}', '<urlset/>' from net.requests r
  where r.url = 'https://myhealthcheckup.co.uk/sitemap.xml' and not exists (select 1 from net._http_response x where x.id = r.id)
    and exists (select 1 from public.system_health_state where check_id = 'sitemap');
  select public.fake_answer(200, '<html>real</html>', 400) $$;
-- One run of the check with everything the test does not touch in good order.
-- Answers how many emails went out.
create function pg_temp.tick() returns bigint language plpgsql as $$
declare v bigint := pg_temp.mails();
begin
  perform pg_temp.answers();
  insert into cache.catalogue_refresh_state values (1, now()) on conflict (id) do update set refreshed_at = now();
  if not exists (select 1 from public.system_health_state where check_id like 'cron:mhc-%') then
    insert into public.scrape_runs (provider_id, status, started_at)
      select distinct j.provider_id, 'success', now() from public.mhc_price_sync_jobs() j
      where j.provider_id <> coalesce(nullif(current_setting('test.stale', true), ''), 'none');
  end if;
  insert into public.os_plugin_sync_log values ('site_status', 'ok', now(), null);
  perform public.system_health_check();
  return pg_temp.mails() - v;
end $$;
-- A day later: reminders are due.
create function pg_temp.day() returns void language sql as $$ select public.time_passes('24 hours 10 minutes') $$;

-- The first run of the release: no complaint, no header, no page read, no freeze,
-- no plugin row, no blog post, no listed test and no recorded email.
select public.check_that(pg_temp.tick() = 0, 'the first run of a healthy copy sends nothing');
select public.check_that((select count(*) from public.system_health_state where status = 'down') = 0, 'and nothing is down');
select public.check_that((select string_agg(check_id, ', ' order by check_id collate "C") from public.system_health_state
  where check_id not like 'price\_sync:%') = 'accreditation_flags, alert_routing, catalogue_copy, catalogue_totals, complaints_unnotified, os_plugins_sync, price_sync_freeze',
  'a check without evidence stores no row');

-- 1. Price sync: a live sync only.
select set_config('test.stale', 'medichecks', false);
delete from public.scrape_runs where provider_id = 'medichecks';
insert into public.scrape_runs (provider_id, status, started_at, scraper_function) values
  ('medichecks', 'success', now(), 'medichecks-firecrawl'), ('medichecks', 'success', now(), 'mhc-image-sync');
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('price_sync:medichecks') = 'down 1', 'an old price function or the picture sync does not make a provider fresh');
select set_config('test.stale', '', false);
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('price_sync:medichecks') = 'ok 0', 'a live sync does');

-- 2. Plugins.
create function pg_temp.plugin(p_id text, p_status text, p_trigger text default 'cron', p_message text default null) returns void language sql as $$
  insert into public.os_plugin_sync_log (plugin_id, status, started_at, message, trigger) values (p_id, p_status, clock_timestamp(), p_message, p_trigger) $$;
insert into public.os_plugin_settings values ('ga4', true), ('turned_off', false);
select pg_temp.plugin('turned_off', 'skipped', 'cron', 'x'), pg_temp.plugin('turned_off', 'error'), pg_temp.plugin('turned_off', 'error');
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('plugin:ga4') = 'no row' and pg_temp.st('plugin:turned_off') = 'no row', 'a plugin nobody connected and one that is turned off are not judged');
select pg_temp.plugin('search_console', 'ok');
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('plugin:search_console') = 'ok 0', 'a plugin with no saved setting is judged from its log');
select pg_temp.plugin('search_console', 'error', 'test', 'bad key'), pg_temp.plugin('search_console', 'error', 'test', 'bad key'), pg_temp.plugin('search_console', 'running');
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('plugin:search_console') = 'ok 0', 'two failed connection tests and a sync still running are not failed syncs');
select pg_temp.plugin('search_console', 'error', 'cron', '403'), pg_temp.plugin('search_console', 'ok', 'test'), pg_temp.plugin('search_console', 'error', 'cron', '403 forbidden');
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('plugin:search_console') = 'down 1' and pg_temp.why('plugin:search_console') = '403 forbidden', 'a good connection test does not hide two failed syncs');
select pg_temp.day();
select public.check_that(pg_temp.tick() = 1 and pg_temp.last_mail() = '[MHC] Still down: AI OS plugin search_console', 'a reminder follows');
select pg_temp.plugin('search_console', 'ok');
select public.check_that(pg_temp.tick() = 1 and pg_temp.last_mail() = '[MHC] Working again: AI OS plugin search_console', 'one good sync ends it');
select pg_temp.plugin('search_console', 'skipped', 'cron', 'This plugin worked before and is no longer set up. Add the key.');
select public.check_that(pg_temp.tick() = 1 and pg_temp.why('plugin:search_console') like 'This plugin worked before%', 'a plugin that lost its credential is down at once');
select pg_temp.plugin('search_console', 'error', 'cron', 'wrong key');
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('plugin:search_console') like 'down%', 'a new key that does not work is not a recovery');
select pg_temp.plugin('search_console', 'ok');
select public.check_that(pg_temp.tick() = 1, 'a sync that works is');
update public.os_plugin_sync_log set started_at = started_at - interval '8 days' where plugin_id = 'search_console';
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('plugin:search_console') = 'no row', 'a plugin without a setting leaves a week after its last sync');
delete from public.os_plugin_sync_log where true;
insert into public.os_plugin_sync_log values ('site_status', 'ok', now() - interval '4 hours', null, 'cron'), ('a1', 'skipped', now(), 'x', 'cron'), ('a1', 'running', now(), null, 'cron'), ('a1', 'ok', now(), null, 'test');
select public.system_health_check();
select public.check_that(pg_temp.st('os_plugins_sync') = 'down 1', 'a skipped or running row, or a test, is not a sync');
delete from public.os_plugin_sync_log where true;
select pg_temp.tick();

-- 3. One fault of the hourly sync, one email.
insert into cron.job (jobname, schedule, command) values ('os-plugins-sync', '23 * * * *', 'select public.call_edge_with_service_role(''https://x.test/functions/v1/os-plugins'')');
create function pg_temp.hourly(p_http int, p_reason text) returns void language sql as $$
  delete from cron.job_run_details where true; delete from public.edge_function_logs where true;
  insert into cron.job_run_details (jobid, status, start_time) select jobid, 'succeeded', now() - a from cron.job, unnest(array[interval '70 minutes', interval '10 minutes']) a where jobname = 'os-plugins-sync' order by a desc;
  insert into public.edge_function_logs (function_name, status, http_status, duration_ms, error_message, triggered_by, created_at)
  select 'os-plugins', case when p_http < 400 then 'success' else 'error' end, p_http, 1000, p_reason, 'cron', now() - a + interval '2 seconds' from unnest(array[interval '70 minutes', interval '10 minutes']) a $$;
insert into public.os_plugin_sync_log (plugin_id, status, started_at, message) values ('search_console', 'error', now() - interval '70 minutes', '403'), ('search_console', 'error', now() - interval '10 minutes', '403');
select pg_temp.hourly(502, 'The hourly sync is not complete. Search Console: 403.');
select public.check_that(pg_temp.tick() = 1 and pg_temp.last_mail() = '[MHC] Down: AI OS plugin search_console', 'one email, from the plugin');
select public.check_that(pg_temp.st('cron:os-plugins-sync') = 'down 2', 'the job still shows as down');
insert into public.os_plugin_sync_log values ('search_console', 'ok', clock_timestamp(), null, 'manual');
select public.check_that(pg_temp.tick() = 1 and pg_temp.last_mail() like '[MHC] Working again: AI OS plugin%', 'after a sync by hand only the recovery goes out');
delete from public.os_plugin_sync_log where true;
select public.check_that(pg_temp.tick() = 1 and pg_temp.last_mail() = '[MHC] Scheduled job failed: Scheduled job os-plugins-sync', 'a 502 that no plugin row explains is emailed as the job''s');
select pg_temp.hourly(200, null);
select pg_temp.tick();
update private.alert_email_log set last_sent_at = last_sent_at - interval '2 hours' where true;
select pg_temp.tick();
update private.alert_email_log set last_sent_at = last_sent_at - interval '2 hours' where true;
insert into public.os_plugin_sync_log (plugin_id, status, started_at, message) values ('search_console', 'skipped', now(), 'lost');
select pg_temp.hourly(500, 'HTTP 500: broken');
select public.check_that(pg_temp.tick() = 2, 'another fault of the job is emailed beside the plugin''s');
delete from cron.job where true; delete from cron.job_run_details where true; delete from public.edge_function_logs where true; delete from public.os_plugin_sync_log where true;
select pg_temp.tick();

-- 4. The sending address.
delete from public.alert_deliveries where true;
delete from private.alert_email_log where true;
insert into public.alert_deliveries (alert_type, subject, outcome, recipients) values ('system_down', 'x', 'sent', 1);
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('email_sender') = 'no row', 'an email that names no sender gives no verdict');
insert into public.alert_deliveries (alert_type, subject, outcome, recipients, sender, created_at) values ('system_down', 'x', 'sent', 1, 'onboarding@resend.dev', '2026-12-31 03:00+00');
select public.check_that(pg_temp.tick() = 1 and pg_temp.last_mail() = '[MHC] Down: Email sending address', 'an email from Resend''s test address is a problem at once');
select public.check_that(pg_temp.why('email_sender') like 'The email of 31/12/2026 03:00 left from Resend''s test address, so myhealthcheckup.co.uk is not verified in Resend.%then send a test alert from Alert routing.', 'the email says what to do');
select pg_temp.day();
update public.system_health_state set last_alerted_at = now() - interval '9 days' where check_id = 'email_sender';
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('email_sender') like 'down%', 'with no reminder');
insert into public.alert_deliveries (alert_type, subject, outcome, recipients, sender) values ('admin_recovery', 'x', 'sent', 1, 'alerts@myhealthcheckup.co.uk');
select public.check_that(pg_temp.tick() = 1 and pg_temp.last_mail() = '[MHC] Working again: Email sending address', 'an email from the real domain ends it');

-- 5. An alert that left no record, beside a recovery email.
update public.stub_mail set mode = 'silent';
delete from public.alert_deliveries where true;
insert into public.alert_deliveries (alert_type, subject, outcome, recipients, created_at) values ('system_down', 'before', 'sent', 1, now() - interval '3 hours');
delete from private.alert_email_log where true;
insert into private.alert_email_log values ('system_down', now() - interval '20 minutes');
insert into public.alert_deliveries (alert_type, subject, outcome, recipients) values ('admin_recovery', 'token', 'sent', 1);
select public.check_that(pg_temp.tick() = 1 and pg_temp.why('alert_delivery') like 'The alert handed over at % left no record: the email function did not answer.', 'a recovery email does not stand in for a lost alert');
update public.stub_mail set mode = 'sent';
delete from private.alert_email_log where true;
insert into public.alert_deliveries (alert_type, subject, outcome, error, created_at) values ('admin_recovery', 'Admin recovery token', 'refused', 'HTTP 403', clock_timestamp());
select public.system_health_check();
select public.check_that(pg_temp.why('alert_delivery') like 'The alert "Admin recovery token", on % did not go: HTTP 403', 'a recovery email that did not go is still reported');
delete from public.alert_deliveries where true; delete from private.alert_email_log where true; delete from public.system_health_state where check_id = 'alert_delivery';

-- 6. Complaints.
insert into public.consumer_complaints (created_at) values (now() - interval '10 minutes');
insert into public.consumer_complaints (created_at, notified_at) values (now() - interval '1 day', now());
insert into public.consumer_complaints (created_at, first_seen_at) values (now() - interval '1 day', now());
select public.check_that(pg_temp.tick() = 0, 'a complaint of ten minutes ago, one emailed and one opened are fine');
insert into public.consumer_complaints (created_at) values ('2026-12-30 10:00+00');
select public.check_that(pg_temp.tick() = 1 and pg_temp.why('complaints_unnotified') = '1 complaint reached neither the support mailbox nor an admin. The oldest came in on 30/12/2026 10:00. Read them in Crux Control, Complaints.', 'one nobody was told about is a problem');
insert into public.consumer_complaints (created_at) values (now() - interval '20 minutes'), (now() - interval '2 hours');
select pg_temp.day();
select public.check_that(pg_temp.tick() = 1 and pg_temp.why('complaints_unnotified') like '3 complaints reached neither%', 'with reminders');
update public.consumer_complaints set first_seen_at = now() where true;
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('complaints_unnotified') = 'ok 0', 'and over once an admin opens the list');

-- 7. The sitemap. The published site has not sent the header yet.
insert into public.provider_tests (provider_id, price, total_expected_cost, scraped_at, lab_ukas_accredited)
  select 'randox', 50, 50, now(), true from generate_series(1, 100);
create function pg_temp.sitemap(p_status int, p_tests text) returns void language sql as $$
  insert into net._http_response (id, status_code, headers, content)
  select r.id, p_status, case when p_tests is null then '{}' else jsonb_build_object('x-mhc-sitemap-tests', p_tests) end, '<urlset/>'
  from net.requests r where r.url = 'https://myhealthcheckup.co.uk/sitemap.xml'
    and not exists (select 1 from net._http_response x where x.id = r.id);
  select public.fake_answer(200, '<html>real</html>', 400) $$;
create function pg_temp.map_tick(p_status int, p_tests text) returns bigint language plpgsql as $$
begin perform pg_temp.sitemap(p_status, p_tests); return pg_temp.tick(); end $$;
select public.check_that(pg_temp.map_tick(200, null) + pg_temp.map_tick(200, null) + pg_temp.map_tick(503, null) + pg_temp.map_tick(404, null) = 0 and pg_temp.st('sitemap') = 'no row', 'before the header was ever seen: silent, whatever the answer');
update public.system_health_probes set requested_at = now() - interval '6 minutes', request_id = -1 where probe_id = 'sitemap';
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('sitemap') = 'no row', 'and silent when no answer comes');
select public.check_that(pg_temp.map_tick(200, '100') = 0 and pg_temp.st('sitemap') = 'ok 0', 'the header is seen once');
select public.check_that(pg_temp.map_tick(200, '90') = 0 and pg_temp.st('sitemap') = 'ok 0', 'nine in ten is enough');
select public.check_that(pg_temp.map_tick(200, '89') = 0 and pg_temp.st('sitemap') = 'ok 1', 'fewer is counted');
select public.check_that(pg_temp.map_tick(200, '89') = 1 and pg_temp.why('sitemap') = 'The sitemap was built from 89 tests, and 100 are listed. Search engines may drop the pages it leaves out.', 'twice in a row is down');
select pg_temp.day();
select public.check_that(pg_temp.map_tick(200, null) = 1 and pg_temp.why('sitemap') = 'The sitemap no longer says how many tests it was built from (x-mhc-sitemap-tests).', 'a missing header is a fault now, with a reminder');
select public.check_that(pg_temp.map_tick(503, null) = 0 and pg_temp.why('sitemap') = 'The sitemap had a fault.', 'and so is an error answer');
select public.check_that(pg_temp.map_tick(200, 'many') = 0 and pg_temp.st('sitemap') like 'down%', 'and a header that is no number');
select public.check_that(pg_temp.map_tick(200, '101') = 1 and pg_temp.last_mail() = '[MHC] Working again: Sitemap', 'a full sitemap ends it');

-- 8. A provider that stays blocked: one row for it, not one for each test.
update public.provider_tests set last_validated_at = now() - interval '4 days 23 hours', scraped_at = now() - interval '60 days' where true;
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('listing_age:randox') = 'ok 0', 'under five days, by the newer check, is fine');
update public.provider_tests set last_validated_at = now() - interval '5 days 1 hour' where true;
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('listing_age:randox') = 'ok 1', 'just over five days counts');
update public.provider_tests set last_validated_at = now() where true;
select pg_temp.tick();
update public.provider_tests set last_validated_at = null, scraped_at = '2026-12-01 06:14+00' where id in (select id from public.provider_tests limit 40);
insert into public.provider_tests (provider_id, is_active, price, total_expected_cost, scraped_at) values ('goodbody-clinic', false, 1, 1, now() - interval '90 days');
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('listing_age:randox') = 'ok 1', 'one run says nothing');
select public.check_that(pg_temp.tick() = 1 and pg_temp.why('listing_age:randox') like '40 of 100 listed tests have not been checked for over five days. The oldest was last checked on 01/12/2026 06:14.%', 'two runs in a row are down');
select public.check_that((select count(*) from public.system_health_state where check_id like 'listing_age:%') = 1, 'one row for the provider, none for a test no longer listed');
select pg_temp.day();
select public.check_that(pg_temp.tick() = 1, 'with a reminder');
update public.provider_tests set scraped_at = now(), last_validated_at = now() where true;
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('listing_age:randox') = 'ok 0', 'read again, it is over');

update public.provider_tests set is_active = false where true;
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('listing_age:randox') = 'no row', 'a provider with no listed test leaves the list');
update public.provider_tests set is_active = true where provider_id = 'randox';

-- 9. Totals and accreditation flags.
update public.provider_tests set total_expected_cost = 60 where id in (select id from public.provider_tests where is_active limit 3);
update public.provider_tests set lab_cqc_regulated = true where id in (select id from public.provider_tests where is_active limit 2);
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('catalogue_totals') = 'ok 1' and pg_temp.st('accreditation_flags') = 'ok 1', 'one run with a difference says nothing');
select public.check_that(pg_temp.tick() = 1 and pg_temp.why('catalogue_totals') like '3 tests hold a total cost%' and pg_temp.why('accreditation_flags') like '2 tests show an accreditation%', 'two are down, in one email');
select pg_temp.day();
update public.provider_tests set last_validated_at = now() where true;
select public.check_that(pg_temp.tick() = 1, 'with a reminder');
update public.provider_tests set total_expected_cost = price, lab_cqc_regulated = null where true;
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('catalogue_totals') = 'ok 0' and pg_temp.st('accreditation_flags') = 'ok 0', 'corrected, both work again');
update public.provider_tests set lab_iso15189 = true where id in (select id from public.provider_tests where is_active limit 1);
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('accreditation_flags') = 'ok 1', 'the laboratory standard is compared too');
update public.provider_tests set lab_iso15189 = null where true;
update public.provider_tests set price = null, total_expected_cost = null where is_active;
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('catalogue_totals') = 'ok 0', 'a test with no price has no total, which is right');

-- 10. A freeze: one email, whatever it stops.
insert into cron.job (jobname, schedule, command)
select j.job_name, '8 */6 * * *', 'select net.http_get(''https://x.test/functions/v1/mhc-shopify-sync?provider=' || j.provider_id || ''')' from public.mhc_price_sync_jobs() j where j.provider_id in ('lola-health', 'clinilabs');
select pg_temp.tick();
insert into public.engine_freezes (path, reason, created_at) values ('*', 'incident', '2026-12-31 09:05+00');
create function pg_temp.frozen_run() returns void language sql as $$
  insert into cron.job_run_details (jobid, status, start_time) select jobid, 'succeeded', now() - interval '20 minutes' from cron.job;
  insert into public.edge_function_logs (function_name, status, http_status, duration_ms, error_message, triggered_by, created_at)
  values ('mhc-shopify-sync', 'error', 423, 100, 'An admin has frozen the price syncs in Crux Control, Clinical safety. Nothing was read or written.', 'cron', now() - interval '20 minutes' + interval '1 second') $$;
select pg_temp.frozen_run();
update public.scrape_runs set started_at = now() - interval '14 hours' where true;
update public.provider_tests set last_validated_at = now() - interval '6 days' where true;
create function pg_temp.frozen_tick() returns bigint language plpgsql as $$
declare v bigint := pg_temp.mails();
begin
  perform pg_temp.answers();
  update cache.catalogue_refresh_state set refreshed_at = now();
  delete from public.os_plugin_sync_log where true;
  insert into public.os_plugin_sync_log values ('site_status', 'ok', now(), null);
  perform public.system_health_check();
  return pg_temp.mails() - v;
end $$;
select public.check_that(pg_temp.frozen_tick() + pg_temp.frozen_tick() = 1 and pg_temp.last_mail() = '[MHC] Down: Price syncs (emergency freeze)', 'a freeze sends one email');
select public.check_that(pg_temp.why('price_sync_freeze') = 'An admin froze the price syncs on 31/12/2026 09:05. Prices are not updating. Release it in Crux Control, Clinical safety.', 'and says how to end it');
select public.check_that((select count(*) from public.system_health_state where status = 'down' and (check_id like 'cron:mhc-%' or check_id like 'price\_sync:%' or check_id = 'listing_age:randox')) >= 12, 'what it stopped shows as down');
select pg_temp.day(), pg_temp.frozen_run();
select public.check_that(pg_temp.frozen_tick() = 1 and (select jsonb_array_length(body -> 'lines') from public.sent_alerts order by id desc limit 1) = 1, 'one reminder, for the freeze alone');
update public.engine_freezes set active = false, unfrozen_at = now();
select public.check_that(pg_temp.frozen_tick() = 1 and pg_temp.last_mail() = '[MHC] Working again: Price syncs (emergency freeze)', 'the release sends the recovery, and no failure of what has not run yet');
update public.engine_freezes set unfrozen_at = now() - interval '6 hours 59 minutes';
select public.check_that(pg_temp.frozen_tick() = 0, 'nor of what still waits for its next sync');
update public.engine_freezes set unfrozen_at = now() - interval '7 hours 1 minute';
select public.check_that(pg_temp.frozen_tick() = 1 and pg_temp.last_mail() like '[MHC] Down: %', 'prices still old seven hours after it are a fault again');
insert into public.scrape_runs (provider_id, status, started_at) select distinct provider_id, 'success', now() from public.mhc_price_sync_jobs();
update public.provider_tests set last_validated_at = now() where true;
select pg_temp.frozen_tick();
-- A fault that is not the freeze is still emailed during one.
update public.engine_freezes set active = true, unfrozen_at = null;
update public.edge_function_logs set http_status = 500, error_message = 'HTTP 500: broken' where true;
insert into cron.job_run_details (jobid, status, start_time) select jobid, 'succeeded', now() - interval '20 minutes' from cron.job;
update public.edge_function_logs set created_at = now() - interval '20 minutes' + interval '1 second' where true;
select public.check_that(pg_temp.frozen_tick() = 2 and exists (select 1 from public.sent_alerts where body ->> 'subject' like '[MHC] Scheduled job failed: %'), 'another fault of a job is emailed during a freeze');
delete from public.engine_freezes where true; delete from cron.job where true; delete from cron.job_run_details where true; delete from public.edge_function_logs where true;
select pg_temp.tick();

-- 11. The page readers for result times.
create function pg_temp.pages(p_provider text, p_ago interval, p_read int, p_found int) returns void language sql as $$
  insert into public.scrape_runs (provider_id, status, started_at, metadata) values (p_provider, 'success', now() - p_ago,
    jsonb_build_object('result_time_pages', jsonb_build_object('asked', '[]'::jsonb, 'pages_read', p_read, 'times_found', p_found))) $$;
select pg_temp.pages('london-health-company', '20 hours', 10, 0), pg_temp.pages('london-health-company', '14 hours', 4, 0);
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('result_times:london-health-company') = 'no row', 'one empty read of enough pages gives no verdict');
select pg_temp.pages('london-health-company', '8 hours', 8, 0), pg_temp.pages('london-health-company', '2 hours', 0, 0), pg_temp.pages('clinilabs', '8 hours', 10, 0), pg_temp.pages('clinilabs', '2 hours', 10, 1);
select public.check_that(pg_temp.tick() = 1 and pg_temp.why('result_times:london-health-company') = 'The last two page reads for London Health Company found no result time on 18 pages. The page layout has probably changed. Nothing stored was removed.', 'two are down, and runs that read few pages are left out');
select public.check_that(pg_temp.st('result_times:clinilabs') = 'ok 0', 'one time found is enough');
select pg_temp.day();
select public.check_that(pg_temp.tick() = 1 and pg_temp.last_mail() like '[MHC] Still down: Result times%', 'with a reminder');
select pg_temp.pages('london-health-company', '1 minute', 10, 9);
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('result_times:london-health-company') = 'ok 0', 'a read that finds times ends it');
insert into public.scrape_runs (provider_id, status, started_at, metadata) values ('randox', 'success', now(), '{"result_time_pages": {"pages_read": "ten"}}'), ('randox', 'success', now(), '{"result_time_pages": null}'), ('randox', 'success', now(), null);
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('result_times:randox') = 'no row', 'a log of another shape is not read');

-- 11b. The page reader for a doctor's review. A page in an unknown layout counts.
create function pg_temp.reviews(p_ago interval, p_read int, p_unread int, p_found int) returns void language sql as $$
  insert into public.scrape_runs (provider_id, status, started_at, metadata) values ('medichecks', 'success', now() - p_ago,
    jsonb_build_object('review_pages', jsonb_build_object('asked', '[]'::jsonb, 'pages_read', p_read, 'pages_unread', p_unread, 'reviews_found', p_found))) $$;
select pg_temp.reviews('8 hours', 24, 0, 0), pg_temp.reviews('3 hours', 3, 0, 0);
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('result_times:medichecks') = 'no row', 'one run whose pages say nothing of a review gives no verdict');
select pg_temp.reviews('2 hours', 0, 15, 0);
select public.check_that(pg_temp.tick() = 1 and pg_temp.last_mail() = '[MHC] Down: Doctor reviews read from pages: Medichecks'
  and pg_temp.why('result_times:medichecks') = 'The last two page reads for Medichecks found no word of a doctor''s review on 39 pages. The page layout has probably changed. Nothing stored was removed.', 'two are down, and the email says of what');
select pg_temp.reviews('1 minute', 20, 4, 17);
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('result_times:medichecks') = 'ok 0', 'a read that finds one ends it');

-- 11c. A sync that is incomplete day after day.
create function pg_temp.partial(p_ago interval, p_message text) returns void language sql as $$
  insert into public.scrape_runs (provider_id, status, started_at, errors) values ('sports-blood-tests', 'partial', now() - p_ago,
    case when p_message is null then '[]' else jsonb_build_array(jsonb_build_object('message', p_message)) end) $$;
delete from public.scrape_runs where provider_id = 'sports-blood-tests';
insert into public.scrape_runs (provider_id, status, started_at) values ('sports-blood-tests', 'success', now() - interval '1 hour');
select pg_temp.partial('50 hours', 'old'), pg_temp.partial('49 hours', 'old'), pg_temp.partial('26 hours', 'old'), pg_temp.partial('80 hours', 'older');
insert into public.scrape_runs (provider_id, status, started_at, scraper_function) values ('sports-blood-tests', 'partial', now() - interval '3 hours', 'mhc-image-sync');
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('price_sync:sports-blood-tests') = 'ok 0', 'incomplete runs on two of the last three days are ordinary');
select pg_temp.partial('2 hours', '25 of 25 pages no longer state the description: their format may have changed, so none was removed.');
select public.check_that(pg_temp.tick() = 1 and pg_temp.last_mail() = '[MHC] Down: Price sync: EDGE'
  and pg_temp.why('price_sync:sports-blood-tests') = 'A sync was incomplete on each of the last three days. The newest reason: 25 of 25 pages no longer state the description: their format may have changed, so none was removed. Until a full sync succeeds, tests the provider has withdrawn stay listed.', 'on each of three days it is down, a good run between them or not, and the email names the provider and the reason');
delete from public.scrape_runs where provider_id = 'sports-blood-tests' and status = 'partial';
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('price_sync:sports-blood-tests') = 'ok 0', 'whole again, it works');
select pg_temp.partial('50 hours', 'old'), pg_temp.partial('26 hours', 'old'), pg_temp.partial('2 hours', null);
select public.check_that(pg_temp.tick() = 1 and pg_temp.why('price_sync:sports-blood-tests') like '%The newest reason: none was recorded.%', 'a run that gave no reason is said too');
delete from public.scrape_runs where provider_id = 'sports-blood-tests' and status = 'partial';
select pg_temp.tick();
select public.check_that((select count(*) from public.system_health_state where label ~ '[a-z]-[a-z]' and check_id ~ '^(price_sync|listing_age|result_times):') = 0, 'no label holds a provider''s id');

-- 12. Blog articles that are listed and cannot be read.
insert into public.provider_blog_posts (provider_id, last_seen_at) values ('lola-health', now()), ('lola-health', now()), ('sports-blood-tests', now());
select public.check_that(pg_temp.tick() = 0 and pg_temp.st('provider_blogs') = 'ok 0', 'before the new daily job has run, unread articles are not a fault');
insert into public.edge_function_logs (function_name, status, http_status, triggered_by, created_at) values ('blog-aggregate', 'success', 401, 'public', now() - interval '9 days'), ('blog-aggregate', 'success', 202, 'cron', now() - interval '2 days');
select public.check_that(pg_temp.tick() = 0, 'nor in its first three days');
insert into public.edge_function_logs (function_name, status, http_status, triggered_by, created_at) values ('blog-aggregate', 'success', 202, 'cron', now() - interval '4 days');
update public.provider_blog_posts set article_read_at = now() where provider_id = 'sports-blood-tests';
select public.check_that(pg_temp.tick() = 1 and pg_temp.why('provider_blogs') = 'The articles are listed, but none could be read: Lola Health (never read).', 'then it is, for the provider it concerns');
insert into public.provider_blog_posts (provider_id, last_seen_at) values ('clinilabs', '2026-12-01 12:00+00');
select public.check_that(pg_temp.tick() = 0 and pg_temp.why('provider_blogs') = 'Nothing new or old read from: Clinilabs (last read 01/12/2026). The articles are listed, but none could be read: Lola Health (never read).', 'both faults can stand side by side, each provider under one');
delete from public.provider_blog_posts where provider_id = 'clinilabs';
update public.provider_blog_posts set article_read_at = now() where ctid = (select ctid from public.provider_blog_posts where provider_id = 'lola-health' order by ctid limit 1);
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('provider_blogs') = 'ok 0', 'one article read ends it');

-- 13. Yearly partitions.
select public.check_that(private.yearly_partition_gap('2026-12-31 00:00+00') is null and pg_temp.st('yearly_partitions') = 'no row', 'without a table split by year there is no verdict');
create table public.funnel_events (at timestamptz) partition by range (at);
create table public.funnel_events_2030 partition of public.funnel_events for values from ('2030-01-01 00:00+00') to ('2031-01-01 00:00+00');
create table public.user_events (at timestamptz) partition by range (at);
create table public.user_events_2030 partition of public.user_events for values from ('2030-01-01 00:00+00') to ('2031-01-01 00:00+00');
create table public.user_events_2031 partition of public.user_events for values from ('2031-01-01 00:00+00') to ('2032-01-01 00:00+00');
select public.check_that(private.yearly_partition_gap('2030-09-30 23:59+00') = '', 'before October next year is not asked for');
select public.check_that(private.yearly_partition_gap('2030-10-01 00:00+00') = 'No partition for 2031 in funnel_events. Writes to them fail from 01/01/2031. The job ensure-yearly-partitions-monthly makes them: see why it did not.', 'from October it is');
select public.check_that(private.yearly_partition_gap('2031-02-01 00:00+00') like 'No partition for 2031 in funnel_events. Writes to them fail now.%', 'and a year that began without one stays reported');
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('yearly_partitions') = 'down 1', 'a missing partition is emailed at once');
select pg_temp.day();
select public.check_that(pg_temp.tick() = 1, 'with a reminder');
do $$ declare t text; y int; begin
  foreach t in array array['funnel_events', 'user_events'] loop
    for y in extract(year from now())::int .. extract(year from now())::int + 1 loop
      execute format('create table if not exists public.%I partition of public.%I for values from (%L) to (%L)', t || '_' || y, t, y || '-01-01 00:00+00', (y + 1) || '-01-01 00:00+00');
    end loop; end loop; end $$;
select public.check_that(pg_temp.tick() = 1 and pg_temp.st('yearly_partitions') = 'ok 0', 'made, it is over');
select public.check_that(not has_function_privilege('service_role', 'private.yearly_partition_gap(timestamptz)', 'execute'), 'no session may call the helper');
select public.check_that((select count(*) from public.system_health_state where status = 'down') = 0, 'at the end nothing is down');
\echo ALL PASSED
