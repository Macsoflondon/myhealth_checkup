-- Scenario checks for system_health_check() (rules added later: health-rules.test.sql):
-- probes, price sync, plugins, AI requests, alert routing and delivery, and
-- when an email goes out. Scheduled jobs are in scheduled-jobs.test.sql.
-- Run with scripts/sql-tests/run-system-health.sh.
\set ON_ERROR_STOP 1

-- The recipient migration: the owner's row gets all six types, once, and no
-- other row changes.
select public.check_that((select alert_types from public.security_alert_recipients where id = 'de25b525-3e2f-4fa3-bb7f-06541a7661c3')
  = '{system_down,system_recovered,cron_failure,rls_failure,backup_restore_failure,soc_incident_opened}', 'the owner receives all six types, his own first');
select public.check_that((select alert_types from public.security_alert_recipients where id = '11111111-1111-4111-8111-111111111111') = '{cron_failure}', 'another recipient is not touched');
select public.check_that((select count(*) from public.security_alert_recipients) = 2, 'no recipient is added');
select public.check_that((select count(*) from public.audit_retention_policy where source = 'alert_deliveries') = 1, 'alert emails have one retention rule');

-- Who can read alert_deliveries.
insert into public.alert_deliveries (alert_type, subject, outcome, recipients) values ('system_down', 'x', 'sent', 1);
create function pg_temp.rows_for(p_role text, p_uid text, p_aal text) returns bigint language plpgsql as $$
declare v bigint;
begin
  perform set_config('test.uid', p_uid, true), set_config('test.jwt', jsonb_build_object('aal', p_aal)::text, true);
  execute format('set local role %I', p_role);
  begin select count(*) into v from public.alert_deliveries;
  exception when insufficient_privilege then v := -1; end;
  reset role;
  return v;
end $$;
select public.check_that(pg_temp.rows_for('authenticated', '00000000-0000-4000-8000-00000000000a', 'aal2') = 1, 'an admin with two-step sign-in reads alert emails');
select public.check_that(pg_temp.rows_for('authenticated', '00000000-0000-4000-8000-00000000000a', 'aal1') = 0, 'an admin without two-step sign-in does not');
select public.check_that(pg_temp.rows_for('authenticated', '00000000-0000-4000-8000-00000000000b', 'aal2') = 0, 'another user does not');
select public.check_that(pg_temp.rows_for('anon', '', '') = -1, 'a visitor is refused');
do $$ begin
  insert into public.alert_deliveries (alert_type, subject, outcome, recipients) values ('system_down', 'x', 'sent', 0);
  raise exception 'FAIL: a sent email needs a recipient';
exception when check_violation then raise notice 'ok: an email nobody took cannot be recorded as sent'; end $$;
delete from public.alert_deliveries where true;

-- Fresh healthy state.
insert into public.scrape_runs (provider_id, status, started_at)
select distinct provider_id, 'success', now() - interval '1 hour' from public.mhc_price_sync_jobs();
insert into public.os_plugin_settings values ('search_console', true), ('site_status', true);
insert into public.os_plugin_sync_log values
  ('search_console', 'ok', now() - interval '30 minutes', null),
  ('site_status', 'error', now() - interval '30 minutes', 'down'),
  ('site_status', 'error', now() - interval '90 minutes', 'down');
insert into cache.catalogue_refresh_state values (1, now() - interval '20 minutes');

create function pg_temp.mails() returns bigint language sql as $$ select count(*) from public.sent_alerts $$;
create function pg_temp.last_mail() returns jsonb language sql as $$ select body from public.sent_alerts order by id desc limit 1 $$;
create function pg_temp.state(p_id text) returns public.system_health_state language sql as $$ select * from public.system_health_state where check_id = p_id $$;

-- Run 1: nothing to evaluate from probes yet; everything else healthy.
select public.system_health_check() as run1 \gset
select public.check_that(pg_temp.mails() = 0, 'run 1 sends nothing');
select public.check_that((select count(*) from public.system_health_probes) = 6, 'run 1 requests six probes');
select public.check_that((select count(*) from public.system_health_state where check_id like 'price_sync:%') = 9, 'run 1 checks all nine providers');
select public.check_that((pg_temp.state('price_sync:sports-blood-tests')).status = 'ok', 'run 1 EDGE has a price sync check');
select public.check_that((select count(*) from public.system_health_state where status = 'down') = 0, 'run 1 nothing down');
select public.check_that(not exists (select 1 from public.system_health_state where check_id = 'plugin:site_status'), 'site_status plugin left to probes');
select public.check_that((pg_temp.state('alert_routing')).status = 'ok', 'run 1 every alert type has a recipient');
select public.check_that((pg_temp.state('catalogue_copy')).status = 'ok', 'run 1 the catalogue copy is fresh');
select public.check_that((select (:'run1'::jsonb->>'checked')::int) = 17, 'run 1 checks 9 providers, os sync, 1 plugin, the catalogue copy, totals, flags, the freeze, complaints and routing');

-- Run 2: site 200, AI engine 500 (first failure, threshold 2): no email.
select public.fake_answer(200, '<html><title>Compare private blood tests</title></html>', 500);
select public.system_health_check();
select public.check_that(pg_temp.mails() = 0, 'run 2 one AI failure sends nothing');
select public.check_that((pg_temp.state('ai_engine')).consecutive_failures = 1 and (pg_temp.state('ai_engine')).status = 'ok', 'run 2 counts one AI failure');
select public.check_that((pg_temp.state('site:https://myhealthcheckup.co.uk/')).status = 'ok', 'run 2 apex ok');
select public.check_that((select count(*) from public.system_health_state where check_id like 'page:%' and status = 'ok' and label like 'Public page https://myhealthcheckup.co.uk/tests/%') = 2, 'run 2 both listing pages ok');

-- Run 3: www shows the Lovable placeholder, AI still 500: AI goes down.
select public.fake_answer(200, '<html>real</html>', 500, 404, '<html><title>No published build</title></html>');
select public.system_health_check();
select public.check_that(pg_temp.mails() = 1, 'run 3 sends one email');
select public.check_that(pg_temp.last_mail()->>'alert_type' = 'system_down', 'run 3 email is system_down');
select public.check_that(pg_temp.last_mail()->>'subject' = '[MHC] Down: AI test finder (ai-human-context)', 'run 3 subject names the AI engine');
select public.check_that(pg_temp.last_mail()->'lines'->>0 = 'AI test finder (ai-human-context): The AI test finder had a fault: AI recommendation service is not configured', 'run 3 line says what the function said, without its status code');
select public.check_that((pg_temp.state('site:https://www.myhealthcheckup.co.uk/')).status = 'ok', 'run 3 www one failure not yet down');

-- Run 4: www placeholder again: www goes down; AI already emailed, no repeat.
select public.fake_answer(200, '<html>real</html>', 500, 404, '<html><title>No published build</title></html>');
select public.system_health_check();
select public.check_that(pg_temp.mails() = 2, 'run 4 sends a second email at once');
select public.check_that(pg_temp.last_mail()->>'subject' = '[MHC] Down: Public site https://www.myhealthcheckup.co.uk/', 'run 4 subject names www');
select public.check_that(pg_temp.last_mail()->'lines'->>0 like '%no published build. Republish%', 'run 4 says republish');
select public.check_that(jsonb_array_length(pg_temp.last_mail()->'lines') = 1, 'run 4 does not repeat the AI engine');

-- Run 5: Medichecks stale for 14 hours: price sync down at once.
update public.scrape_runs set started_at = now() - interval '14 hours' where provider_id = 'medichecks';
select public.fake_answer(200, '<html>real</html>', 500, 404, '<html>no published build</html>');
select public.system_health_check();
select public.check_that(pg_temp.last_mail()->>'subject' = '[MHC] Down: Price sync: Medichecks', 'run 5 alerts the stale provider');

-- Run 6: www recovers, Medichecks syncs: one recovery email naming both.
insert into public.scrape_runs values ('medichecks', 'partial', now());
select public.fake_answer(200, '<html>real</html>', 500);
select public.system_health_check();
select public.check_that(pg_temp.last_mail()->>'alert_type' = 'system_recovered', 'run 6 sends a recovery');
select public.check_that(jsonb_array_length(pg_temp.last_mail()->'lines') = 2, 'run 6 recovery lists both');
select public.check_that((select bool_and(l ~ ' works again\. It had failed since \d\d/\d\d/\d{4} \d\d:\d\d\.$') from jsonb_array_elements_text(pg_temp.last_mail()->'lines') l), 'run 6 each says since when it had failed');
select public.check_that((pg_temp.state('price_sync:medichecks')).alert_count = 0 and (pg_temp.state('price_sync:medichecks')).failing_since is null, 'run 6 the problem is closed');
select pg_temp.mails() as before6 \gset
select public.fake_answer(200, '<html>real</html>', 500);
select public.system_health_check();
select public.check_that(pg_temp.mails() = :before6, 'run 6 a recovery is emailed once');

-- Reminders for one long problem: a day apart three times, then a week apart.
create function pg_temp.next_day() returns bigint language plpgsql as $$
declare v bigint := (select count(*) from public.sent_alerts);
begin
  perform public.time_passes('24 hours 10 minutes');
  insert into public.scrape_runs (provider_id, status, started_at)
    select distinct provider_id, 'success', now() - interval '1 hour' from public.mhc_price_sync_jobs();
  insert into public.os_plugin_sync_log values ('search_console', 'ok', now(), null);
  perform public.fake_answer(200, '<html>real</html>', 500);
  perform public.system_health_check();
  return (select count(*) from public.sent_alerts) - v;
end $$;
select public.check_that(pg_temp.next_day() = 1, 'day 1: one reminder');
select public.check_that(pg_temp.last_mail()->>'subject' = '[MHC] Still down: AI test finder (ai-human-context)', 'the reminder says still down');
select public.check_that(pg_temp.last_mail()->'lines'->>0 like '%still failing since%The AI test finder had a fault: %', 'the reminder says since when and why');
select public.check_that(pg_temp.next_day() = 1 and pg_temp.next_day() = 1, 'days 2 and 3: one reminder each');
select public.check_that(pg_temp.next_day() + pg_temp.next_day() + pg_temp.next_day() + pg_temp.next_day() + pg_temp.next_day() + pg_temp.next_day() = 0, 'days 4 to 9: none');
select public.check_that(pg_temp.next_day() = 1, 'day 10: a week after the last one');

-- A reminder that is due takes the nearly due ones with it.
update public.system_health_state set status = 'down', consecutive_failures = 3, alert_count = 1, detail = 'x', failing_since = now() - interval '14 hours',
  last_alerted_at = now() - interval '13 hours' where check_id = 'page:https://myhealthcheckup.co.uk/tests/vitamins';
update public.system_health_state set alert_count = 1, last_alerted_at = now() - interval '25 hours' where check_id = 'ai_engine';
select pg_temp.mails() as before_group \gset
delete from public.system_health_probes where probe_id like 'page:%';
insert into public.system_health_probes values ('page:https://myhealthcheckup.co.uk/tests/vitamins', -1, now());
select public.system_health_check();
select public.check_that(pg_temp.mails() = :before_group + 1 and jsonb_array_length(pg_temp.last_mail()->'lines') = 2, 'one reminder email for both problems');
-- Which reminders go, by how long ago each problem was last emailed. Lines sent.
create function pg_temp.reminded(p_count int, p_ai interval, p_page interval) returns int language plpgsql as $$
declare v bigint := pg_temp.mails();
begin
  update public.system_health_state set status = 'down', consecutive_failures = 3, alert_count = p_count, detail = 'x', failing_since = now() - interval '20 days',
    last_alerted_at = now() - case check_id when 'ai_engine' then p_ai else p_page end
    where check_id in ('ai_engine', 'page:https://myhealthcheckup.co.uk/tests/vitamins');
  delete from public.system_health_probes where probe_id like 'page:%';
  insert into public.system_health_probes values ('page:https://myhealthcheckup.co.uk/tests/vitamins', -1, now());
  perform public.system_health_check();
  return case when pg_temp.mails() = v then 0 else jsonb_array_length(pg_temp.last_mail() -> 'lines') end;
end $$;
select public.check_that(pg_temp.reminded(1, '25 hours', '11 hours') = 1, 'one emailed less than 12 hours ago waits for its own reminder');
select public.check_that(pg_temp.reminded(1, '23 hours', '23 hours') = 0, 'nothing goes before a day has passed');
select public.check_that(pg_temp.reminded(4, '167 hours', '167 hours') = 0, 'nor, after three days of reminders, before a week has');
select public.check_that(pg_temp.reminded(4, '169 hours', '157 hours') = 2 and pg_temp.reminded(4, '169 hours', '155 hours') = 1, 'a weekly one takes only those due within 12 hours');

-- What each answer says of the site and of the AI test finder. Undone at the end.
begin;
create function pg_temp.says(p_probe text, p_status integer, p_headers jsonb, p_content text, p_timed_out boolean) returns text language plpgsql as $$
begin
  delete from net._http_response where id = -7;
  insert into net._http_response (id, status_code, headers, content, timed_out) values (-7, p_status, p_headers, p_content, p_timed_out);
  update public.system_health_probes set request_id = case when probe_id = p_probe then -7 else -8 end, requested_at = now();
  perform public.system_health_check();
  return (select case when s.consecutive_failures = 0 then 'ok' else s.detail end from public.system_health_state s where s.check_id = p_probe);
end $$;
\set apex 'site:https://myhealthcheckup.co.uk/'
select public.check_that(pg_temp.says(:'apex', 200, '{}', null, false) = 'ok' and pg_temp.says(:'apex', 301, '{}', '', false) = 'ok', 'a page or a redirect is the site answering, with or without a text');
select public.check_that(pg_temp.says(:'apex', null, '{}', null, true) = 'The request timed out.', 'a site that never answers is a failure');
select public.check_that(pg_temp.says(:'apex', null, '{}', null, false) = 'The request timed out.', 'and so is an answer with no status');
select public.check_that(pg_temp.says(:'apex', 503, '{}', '', false) = 'The host had a fault.' and pg_temp.says(:'apex', 404, '{}', '', false) = 'The host was not found.', 'an error page is a failure without any word of Lovable''s');
select public.check_that(pg_temp.says(:'apex', 200, '{"x-lovable-serve-error": "dwl_no_hash"}', '', false) like '%no published build%', 'Lovable''s own error is one whatever the status');
select public.check_that(pg_temp.says('ai_engine', s, '{}', '{}', false) = 'ok', format('the AI test finder works when it answers %s', s)) from unnest(array[200, 400, 401, 429]) s;
select public.check_that(pg_temp.says('ai_engine', 404, '{}', '', false) = 'The AI test finder was not found.', 'and not when it is gone');
insert into public.system_health_probes values ('site:https://left.example.test/', -8, now());
select public.system_health_check();
select public.check_that((select count(*) = 6 and bool_and(probe_id not like '%left%') from public.system_health_probes), 'an address no longer listed is forgotten, and the six stay');
rollback;

-- A probe nobody answered for over five minutes counts as a failure; one still
-- pending gives no verdict.
select (pg_temp.state('ai_engine')).consecutive_failures as ai_before \gset
update public.system_health_probes set requested_at = now() - interval '6 minutes' where probe_id = 'site:https://myhealthcheckup.co.uk/';
select public.system_health_check();
select public.check_that((pg_temp.state('site:https://myhealthcheckup.co.uk/')).detail = 'No response within five minutes.', 'an unanswered probe fails');
select public.check_that((pg_temp.state('ai_engine')).consecutive_failures = :ai_before, 'a pending probe gives no verdict');

-- Listing pages: 500, and 200 with the router's degraded header.
create function pg_temp.answer_page(p_path text, p_status int, p_headers jsonb) returns void language sql as $$
  insert into net._http_response (id, status_code, headers, content)
  select r.id, p_status, p_headers, '<!DOCTYPE html><html><body>page</body></html>'
  from net.requests r
  where r.url = 'https://myhealthcheckup.co.uk' || p_path
    and not exists (select 1 from net._http_response x where x.id = r.id)
$$;
update public.system_health_state set status = 'ok', consecutive_failures = 0, alert_count = 0, failing_since = null where true;
select pg_temp.answer_page('/tests/thyroid', 500, '{}');
select pg_temp.answer_page('/tests/vitamins', 200, '{"x-mhc-degraded": "1"}');
select public.fake_answer(200, '<html>real</html>', 400);
select pg_temp.mails() as before10 \gset
select public.system_health_check();
select public.check_that(pg_temp.mails() = :before10, 'one page failure sends nothing');
select public.check_that((select count(*) from public.system_health_state where check_id like 'page:%' and consecutive_failures = 1 and status = 'ok') = 2, 'one failure counted per page');
select public.check_that((pg_temp.state('ai_engine')).status = 'ok', 'an empty request refused with 400 is a working function');
select pg_temp.answer_page('/tests/thyroid', 500, '{}');
select pg_temp.answer_page('/tests/vitamins', 200, '{"x-mhc-degraded": "1"}');
select public.fake_answer(200, '<html>real</html>', 400);
select public.system_health_check();
select public.check_that(pg_temp.mails() = :before10 + 1 and pg_temp.last_mail()->>'subject' = '[MHC] Down: Public page https://myhealthcheckup.co.uk/tests/thyroid, Public page https://myhealthcheckup.co.uk/tests/vitamins', 'one email names both pages');
select public.check_that((pg_temp.last_mail()->'lines')::text like '%tests/thyroid: The page had a fault.%', 'a line says the page had a fault');
select public.check_that((pg_temp.last_mail()->'lines')::text like '%tests/vitamins: The page loaded, but its test catalogue failed to load%', 'a line explains the degraded page');
select pg_temp.answer_page('/tests/thyroid', 404, '{"x-lovable-serve-error": "dwl_no_hash"}');
select pg_temp.answer_page('/tests/vitamins', 200, '{}');
select public.fake_answer(200, '<html>real</html>', 400);
select public.system_health_check();
select public.check_that(pg_temp.last_mail()->>'subject' = '[MHC] Working again: Public page https://myhealthcheckup.co.uk/tests/vitamins', 'the page that works again is named');
select public.check_that((pg_temp.state('page:https://myhealthcheckup.co.uk/tests/thyroid')).detail like 'The page did not load: Lovable reports no published build.%', 'a placeholder page says republish');

-- A plugin is down after two failed syncs, not one.
insert into public.os_plugin_sync_log values ('search_console', 'error', now() + interval '1 second', '403 forbidden');
select public.system_health_check();
select public.check_that((pg_temp.state('plugin:search_console')).status = 'ok', 'one failed plugin sync is not down');
insert into public.os_plugin_sync_log values ('search_console', 'error', now() + interval '2 seconds', '403 forbidden');
select public.system_health_check();
select public.check_that((pg_temp.state('plugin:search_console')).detail = '403 forbidden', 'two failed plugin syncs are');

-- AI requests: judged by what really happened.
create function pg_temp.ai(p_success boolean, p_cause text, p_model text default 'claude-haiku-5-5', p_type text default null) returns void language sql as $$
  insert into public.ai_operation_logs (job_type, model, success, error_type, metadata, created_at)
  values ('ai-human-context', p_model, p_success, p_type, case when p_cause is null then '{}' else jsonb_build_object('failure', p_cause) end, clock_timestamp()) $$;
create function pg_temp.ai_state() returns text language sql as $$
  select status || ' ' || consecutive_failures from public.system_health_state where check_id = 'ai:ai-human-context' $$;
select pg_temp.ai(false, null, 'gpt-4o-mini', 'ai_fallback_used'), pg_temp.ai(false, null, 'google/gemini-3-flash-preview'), pg_temp.ai(false, null, 'openai/gpt-6-astra');
select public.system_health_check();
select public.check_that(pg_temp.ai_state() is null, 'rows of the engine Claude replaced give no verdict');
select pg_temp.ai(true, null);
select public.system_health_check();
select public.check_that(pg_temp.ai_state() = 'ok 0', 'an answered request is ok');
select pg_temp.ai(false, 'overloaded', 'claude-haiku-5-5', 'ai_fallback_used');
select public.system_health_check();
select public.check_that(pg_temp.ai_state() = 'ok 1', 'one overloaded request is counted, not down');
select pg_temp.ai(false, 'timeout', 'claude-haiku-5-5', 'ai_fallback_used');
select pg_temp.ai(null, null, null, 'ai_paused');
select pg_temp.ai(false, 'refused');
select public.system_health_check();
select public.check_that(pg_temp.ai_state() = 'down 2', 'two failures in a row are down; paused and refused rows are left out');
select public.check_that((pg_temp.state('ai:ai-human-context')).detail like '%the answer took too long. The visitor got the keyword result.', 'the cause is in plain words');
select public.check_that(pg_temp.last_mail()->>'subject' = '[MHC] Down: AI requests: test finder', 'the owner hears the AI feature is down');
select pg_temp.ai(true, null);
select public.system_health_check();
select public.check_that(pg_temp.ai_state() = 'ok 0', 'one answered request ends it');
select pg_temp.ai(false, 'out_of_credits', 'claude-haiku-5-5', 'ai_fallback_used');
select public.system_health_check();
select public.check_that(pg_temp.ai_state() = 'down 1' and (pg_temp.state('ai:ai-human-context')).detail like '%no AI credits left%', 'an empty account is down at once (8 and 12 December)');
select public.check_that((pg_temp.state('ai:ai-human-context')).detail like '%the Lovable workspace has no AI credits left%', 'and the words name the account that pays');
update public.ai_operation_logs set metadata = metadata || '{"route": "anthropic"}' where metadata ->> 'failure' = 'out_of_credits';
select public.system_health_check();
select public.check_that((pg_temp.state('ai:ai-human-context')).detail like '%the Anthropic account has no credit left%', 'or the owner''s own account when he set a key');
delete from public.ai_operation_logs where true;
select public.system_health_check();
select public.check_that(pg_temp.ai_state() is null, 'a feature with no request left has no row');

-- The catalogue copy.
update cache.catalogue_refresh_state set refreshed_at = now() - interval '2 hours';
select public.system_health_check();
select public.check_that((pg_temp.state('catalogue_copy')).status = 'down', 'a copy older than 90 minutes is down');
update cache.catalogue_refresh_state set refreshed_at = now();
select public.system_health_check();

-- Provider blogs: named once, without reminders.
select public.check_that((select count(*) from public.system_health_state where check_id = 'provider_blogs') = 0, 'no blog posts, no verdict');
insert into public.provider_blog_posts values ('medichecks', now() - interval '71 hours');
select public.system_health_check();
select public.check_that((pg_temp.state('provider_blogs')).status = 'ok', 'a blog last read just under three days ago is not quiet');
update public.provider_blog_posts set last_seen_at = now() - interval '73 hours';
select public.system_health_check();
select public.check_that((pg_temp.state('provider_blogs')).status = 'down', 'one last read just over three days ago is');
delete from public.provider_blog_posts;
delete from public.system_health_state where check_id = 'provider_blogs';
insert into public.provider_blog_posts values ('medichecks', now()), ('lola-health', now() - interval '22 days');
select public.system_health_check();
select public.check_that((pg_temp.state('provider_blogs')).status = 'down' and (pg_temp.state('provider_blogs')).detail like 'Nothing new or old read from: Lola Health (last read %).', 'a provider blog that gives nothing is named');
select pg_temp.mails() as before_blogs \gset
update public.system_health_state set last_alerted_at = now() - interval '9 days' where check_id = 'provider_blogs';
select public.system_health_check();
select public.check_that(pg_temp.mails() = :before_blogs, 'and emailed once only');
update public.provider_blog_posts set last_seen_at = now();
select public.system_health_check();
select public.check_that((pg_temp.state('provider_blogs')).status = 'ok', 'and ok once it gives posts again');

-- Routing: a type nobody receives is a problem, emailed once and never again.
update public.security_alert_recipients set alert_types = '{system_down,system_recovered}' where email = 'owner@example.test';
select public.system_health_check();
select public.check_that((pg_temp.state('alert_routing')).detail = 'No enabled recipient for: cron_failure, rls_failure, backup_restore_failure, soc_incident_opened. Choose one in Alert routing.', 'the state of 28/12/2026 is a problem');
select public.check_that((pg_temp.last_mail()->'lines')::text like '%No enabled recipient for: cron_failure%', 'and is emailed');
select pg_temp.mails() as before_routing \gset
update public.system_health_state set last_alerted_at = now() - interval '9 days' where check_id = 'alert_routing';
select public.system_health_check();
select public.check_that(pg_temp.mails() = :before_routing, 'with no reminders');
update public.security_alert_recipients set alert_types = private.routed_alert_types() where email = 'owner@example.test';
update public.security_alert_recipients set enabled = false where true;
select public.system_health_check();
select public.check_that((pg_temp.state('alert_routing')).detail like '%system_down%', 'a switched-off recipient receives nothing');
update public.security_alert_recipients set enabled = true where email = 'owner@example.test';
select public.system_health_check();

-- Delivery: refused, unanswered, or not even handed over.
update public.stub_mail set mode = 'refused';
update cache.catalogue_refresh_state set refreshed_at = now() - interval '2 hours';
select public.system_health_check();
select public.system_health_check();
select public.check_that((pg_temp.state('alert_delivery')).status = 'down' and (pg_temp.state('alert_delivery')).detail like '%did not go: 1 of 1 not accepted: HTTP 403', 'a refused email is a problem');
select public.check_that((pg_temp.state('alert_delivery')).detail like 'The alert "[MHC] %", on %', 'and it names the alert that was lost');
update public.stub_mail set mode = 'silent';
select public.time_passes('26 hours');
select public.system_health_check();
select public.time_passes('10 minutes');
select public.system_health_check();
select public.check_that((pg_temp.state('alert_delivery')).detail like '%left no record: the email function did not answer.', 'an email nobody accounts for is a problem');
update public.stub_mail set mode = 'raise';
select public.time_passes('26 hours');
select public.system_health_check() as raised \gset
select public.check_that((select outcome || ' ' || error from public.alert_deliveries order by created_at desc limit 1) = 'failed The email could not be handed over: Missing Vault secret: service_role_key', 'without the key the attempt is recorded as failed');
select public.check_that((pg_temp.state('catalogue_copy')).status = 'down', 'and the run still stores what it found');
update public.stub_mail set mode = 'sent';
-- Two emails in one minute: the good one must not hide the lost one.
insert into public.alert_deliveries (alert_type, subject, outcome, error, created_at) values
  ('rls_failure', '[MHC] Access rule check failed', 'failed', 'no answer', clock_timestamp());
insert into public.alert_deliveries (alert_type, subject, outcome, recipients, created_at) values
  ('cron_failure', '[MHC] Scheduled job failed', 'sent', 1, clock_timestamp() + interval '1 second');
select public.system_health_check();
select public.check_that((pg_temp.state('alert_delivery')).status = 'down' and (pg_temp.state('alert_delivery')).detail like '%Access rule check failed%', 'a good email in the same minute does not hide a lost one');
select public.time_passes('20 minutes');
select public.system_health_check();
select public.check_that((pg_temp.state('alert_delivery')).status = 'ok', 'and it clears once later emails go');

-- A preview copy holds no service key: it calls nobody, and still stores its checks.
delete from vault.secrets where true;
select count(*) as requests_before from net.requests \gset
select public.system_health_check();
select public.check_that((select count(*) from net.requests) = :requests_before and (select count(*) from public.system_health_probes) = 0, 'without the service key no request is made');
insert into vault.secrets values ('service_role_key');
select public.system_health_check();
select public.check_that((select count(*) from net.requests) = :requests_before + 6, 'with it the six probes are back');

-- Checks whose subject is gone.
insert into public.system_health_state (check_id, label, status) values
  ('cron:security-scan-snapshot-hourly', 'x', 'ok'), ('price_sync:thyrocare', 'x', 'down'), ('plugin:never_synced', 'x', 'ok'), ('page:https://old.test/', 'x', 'down');
-- One retired while it worked, one while it was down and had been emailed about.
insert into public.system_health_state (check_id, label, status, alert_count, failing_since, last_alerted_at) values
  ('cron:refresh-live-comparison-panels-6h', 'Retired while it worked', 'ok', 0, null, null),
  ('cron:retired-while-down', 'Retired while down', 'down', 2, now() - interval '3 days', now() - interval '2 days');
select public.system_health_check();
select public.check_that(
  not exists (select 1 from public.system_health_state where check_id in ('cron:refresh-live-comparison-panels-6h', 'cron:retired-while-down'))
  and not exists (select 1 from public.sent_alerts a where a.body::text ~* 'live-comparison-panels|retired while'),
  'a retired job is forgotten and no email names it');
select public.check_that((select count(*) from public.system_health_state where check_id in ('cron:security-scan-snapshot-hourly', 'price_sync:thyrocare', 'plugin:never_synced', 'page:https://old.test/')) = 0, 'rows of removed jobs, providers, plugins and pages go');

select public.check_that((select count(*) from cron.job where jobname = 'system-health-check' and schedule = '*/10 * * * *') = 1, 'cron job scheduled every ten minutes');
select public.check_that(not has_function_privilege('authenticated', 'public.system_health_check()', 'execute') and has_function_privilege('service_role', 'public.system_health_check()', 'execute'), 'only the service role may run the health check');
\echo ALL PASSED
