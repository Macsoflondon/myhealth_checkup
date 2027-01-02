-- Scenario checks for migrations 20270102120547 to 20270102120551 and 20270102120605.
-- Run through run-cc-security.sh only. Never load into a real project.
-- Everything happens in one transaction that is rolled back at the end.
\set ON_ERROR_STOP 1
begin;

create schema t;
grant usage on schema t to anon, authenticated, service_role;
create function t.ok(p boolean, label text) returns void language plpgsql as $$
begin
  if p is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'ok: %', label;
end $$;
-- True when the statement is refused for lack of a privilege.
create function t.refused(cmd text) returns boolean language plpgsql as $$
begin execute cmd; return false; exception when insufficient_privilege then return true; end $$;
-- The message a statement fails with, or null when it runs.
create function t.error_of(cmd text) returns text language plpgsql as $$
begin execute cmd; return null; exception when others then return sqlerrm; end $$;
-- A browser session: the API role with the user's token.
create function t.sign_in(who uuid, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', who, 'role', 'authenticated', 'aal', aal)::text, true);
  set local role authenticated;
end $$;
create function t.as_visitor() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;
-- A server function: the service key, with no signed-in user.
create function t.as_server() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;
-- The database owner, as a migration or a scheduled job runs.
create function t.as_owner() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end $$;

\set admin '00000000-0000-4000-8000-0000000000a1'
\set member '00000000-0000-4000-8000-0000000000b1'
insert into public.user_roles (user_id, role) values (:'admin', 'admin');

-- Two networks as the functions store them: 64 lower-case hex characters.
\set net1 '3fa9c2d4e1b05a6c7d8e9f00112233445566778899aabbccddeeff0011223344'
\set net2 'b7e1000000000000000000000000000000000000000000000000000000000002'

-- ---------------------------------------------------------------------------
\echo == The automations key goes to this project only (20270102120547)
-- ---------------------------------------------------------------------------
\set fn 'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/'
\set refusal 'Refusing to send the automations key to a URL that is not a function of this project'
select t.as_owner();
-- The check comes before the key is read: with no key in Vault yet, a wrong
-- URL is refused for its address, not for the missing key.
select t.ok(t.error_of(format('select public.call_edge_with_automations(%L)', 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/blog-aggregate'))
  = :'refusal', 'a wrong URL is refused before the key is read');
select t.ok(t.error_of(format('select public.call_edge_with_automations(%L)', :'fn' || 'blog-aggregate'))
  = 'Missing Vault secret: automations_apikey', 'a right URL with no key in Vault still says the key is missing');
insert into vault.secrets (name, secret) values ('automations_apikey', 'test-automations-key');

-- Every scheduled job that names the helper, run as pg_cron runs it.
do $$
declare j record;
begin
  for j in select jobname, command from cron.job where command like '%call_edge_with_automations%' loop
    execute j.command;
  end loop;
end $$;
select t.ok((select count(*) = 1 from cron.job where command like '%call_edge_with_automations%'),
  'one scheduled job uses the helper, as on production');
select t.ok((select count(*) = 1
    and bool_and(url = 'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/blog-aggregate'
      and method = 'POST' and convert_from(body, 'UTF8')::jsonb = '{"source":"pg_cron"}'
      and headers ->> 'Authorization' = 'Bearer test-automations-key'
      and headers ->> 'apikey' = 'test-automations-key'
      and headers ->> 'x-api-key' = 'test-automations-key'
      and headers ->> 'x-automation-key' = 'test-automations-key'
      and headers ->> 'x-cron-key' = 'test-automations-key'
      and headers ->> 'x-cron-secret' = 'test-automations-key')
  from net.http_request_queue),
  'the blog job still reaches blog-aggregate, with the key in the same six headers');
select count(*) as queued from net.http_request_queue \gset
select t.ok(public.call_edge_with_automations(:'fn' || 'blog-aggregate?source=manual') is not null
  and public.call_edge_with_automations('https://clvuioagsgfadynuvodj.functions.supabase.co/blog-aggregate') is not null,
  'a function of this project is reached by either of its addresses');
select t.ok((select bool_and(t.error_of(format('select public.call_edge_with_automations(%L)', u)) = :'refusal')
  from unnest(array[
    'https://abcdefghijklmnopqrst.supabase.co/functions/v1/blog-aggregate',
    'https://another-project.functions.supabase.co/blog-aggregate',
    'https://clvuioagsgfadynuvodj.supabase.co.example.test/functions/v1/blog-aggregate',
    'https://clvuioagsgfadynuvodj.supabase.co@example.test/functions/v1/blog-aggregate',
    'https://example.test/?next=https://clvuioagsgfadynuvodj.supabase.co/functions/v1/blog-aggregate',
    'http://clvuioagsgfadynuvodj.supabase.co/functions/v1/blog-aggregate',
    'https://clvuioagsgfadynuvodj.supabase.co/rest/v1/user_roles',
    'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/',
    'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/../../rest/v1/user_roles',
    'HTTPS://CLVUIOAGSGFADYNUVODJ.SUPABASE.CO/functions/v1/blog-aggregate',
    ' https://clvuioagsgfadynuvodj.supabase.co/functions/v1/blog-aggregate',
    'https://example.test/collect',
    '']) u), 'another project, another host or another path is refused, however it is dressed');
select t.ok(t.error_of('select public.call_edge_with_automations(null)') = :'refusal', 'and so is no URL at all');
select t.ok((select count(*) = :queued + 2 from net.http_request_queue), 'nothing was sent for a refused URL');
select t.ok((select not prosecdef and proconfig = array['search_path=public, vault']
  from pg_proc where oid = 'public.call_edge_with_automations(text, jsonb)'::regprocedure),
  'the helper keeps its shape: not a definer function, the same search path');
select t.sign_in(:'admin');
select t.ok(t.refused(format('select public.call_edge_with_automations(%L)', :'fn' || 'blog-aggregate')),
  'an admin session cannot call the helper');
select t.as_visitor();
select t.ok(t.refused(format('select public.call_edge_with_automations(%L)', :'fn' || 'blog-aggregate')),
  'nor can a visitor');
select t.as_owner();

-- ---------------------------------------------------------------------------
\echo == The refused call log keeps no address (20270102120550)
-- ---------------------------------------------------------------------------
-- A row written before this release, with the address the old function sent.
alter table public.protected_call_log disable trigger user;
insert into public.protected_call_log (id, function_name, status, ip_address, created_at)
values ('00000000-0000-4000-8000-00000000d001', 'gsc-resubmit-sitemap', 'allowed', '203.0.113.9', now() - interval '20 days');
alter table public.protected_call_log enable trigger user;

select t.as_server();
insert into public.protected_call_log (function_name, status, ip_address, user_agent, details) values
  ('os-plugins', 'allowed', '203.0.113.9', 'curl/8', null),
  ('os-plugins', 'allowed', '2001:db8::1', null, null),
  ('os-plugins', 'allowed', 'not an address at all', null, null),
  ('os-plugins', 'allowed', upper(:'net1'), null, null),
  ('os-plugins', 'allowed', :'net1' || '0', null, null),
  ('os-plugins', 'allowed', left(:'net1', 63), null, null),
  ('os-plugins', 'allowed', :'net1', 'Mozilla/5.0', '{"note": "Bearer abc.def.ghi"}');
select t.as_owner();
select t.ok((select count(*) = 6 and count(ip_address) = 0 from public.protected_call_log
  where function_name = 'os-plugins' and details is null),
  'an address, or any text that is not a keyed hash, is stored as nothing');
select t.ok((select ip_address = :'net1' and user_agent = 'Mozilla/5.0' and details ->> 'note' = 'Bearer [REDACTED]'
  from public.protected_call_log where details is not null),
  'a keyed hash is kept, and the rest of the row is cleaned as before');
update public.protected_call_log set details = '{"seen": true}' where id = '00000000-0000-4000-8000-00000000d001';
select t.ok((select ip_address = '203.0.113.9' from public.protected_call_log where id = '00000000-0000-4000-8000-00000000d001'),
  'a row from before this release keeps what it holds when another column changes');
update public.protected_call_log set ip_address = '198.51.100.7' where id = '00000000-0000-4000-8000-00000000d001';
select t.ok((select ip_address is null from public.protected_call_log where id = '00000000-0000-4000-8000-00000000d001'),
  'but no update can write an address');
delete from public.protected_call_log;

-- Refused calls from one network: the fifth in 15 minutes raises one alert.
select t.as_server();
insert into public.protected_call_log (function_name, status, ip_address)
select 'os-plugins', 'denied', :'net1' from generate_series(1, 4);
select t.ok((select count(*) = 0 from public.scraper_alerts), 'four refused calls from one network raise nothing');
insert into public.protected_call_log (function_name, status, ip_address) values ('gsc-resubmit-sitemap', 'denied', :'net1');
select t.ok((select count(*) = 1 from public.scraper_alerts where alert_type = 'denied_call_burst'
    and provider_id = 'network:3fa9c2d4e1b0' and severity = 'warning' and current_count = 5
    and message = '5 refused calls in 15 minutes from one network (reference 3fa9c2d4e1b0), the last to gsc-resubmit-sitemap'),
  'the fifth raises one alert that names the network by its reference, in plain words');
select t.ok((select position(:'net1' in message || provider_id) = 0 and message !~ '\d+\.\d+\.\d+\.\d+'
  from public.scraper_alerts), 'the alert holds neither an address nor the whole hash');
insert into public.protected_call_log (function_name, status, ip_address)
select 'os-plugins', 'denied', :'net1' from generate_series(1, 3);
select t.ok((select count(*) = 1 from public.scraper_alerts), 'more refused calls in the same hour add no second alert');
-- An hour later the next one may be told again, and only the last 15 minutes count.
select t.as_owner();
update public.scraper_alerts set created_at = now() - interval '61 minutes';
alter table public.protected_call_log disable trigger user;
update public.protected_call_log set created_at = now() - interval '16 minutes';
alter table public.protected_call_log enable trigger user;
insert into public.protected_call_log (function_name, status, ip_address) values ('os-plugins', 'denied', :'net1');
select t.ok((select count(*) = 1 from public.scraper_alerts), 'refused calls older than 15 minutes are not counted');
insert into public.protected_call_log (function_name, status, ip_address)
select 'os-plugins', 'denied', :'net1' from generate_series(1, 4);
select t.ok((select count(*) = 2 from public.scraper_alerts), 'an alert over an hour old does not hide a new burst');
update public.scraper_alerts set created_at = now() - interval '61 minutes';
insert into public.protected_call_log (function_name, status, ip_address)
select 'os-plugins', 'denied', :'net1' from generate_series(1, 14);
select t.ok((select array_agg(current_count || ' ' || severity order by current_count::text) = array['19 warning', '5 warning', '5 warning']
  from public.scraper_alerts), 'a burst that goes on is told once an hour');
update public.scraper_alerts set created_at = now() - interval '61 minutes';
insert into public.protected_call_log (function_name, status, ip_address, user_agent, details)
values ('os-plugins', 'denied', :'net1', repeat('u', 600), jsonb_build_object('note', repeat('d', 9000)));
select t.ok((select count(*) = 1 from public.scraper_alerts where severity = 'critical' and current_count = 20), 'twenty refused calls are critical');
select t.ok((select user_agent = repeat('u', 512) and details ->> 'truncated' = 'true' and length(details ->> 'preview') = 1024
  from public.protected_call_log where length(user_agent) > 100), 'a long browser name and a long detail are cut');
delete from public.scraper_alerts where id not in (select id from public.scraper_alerts order by created_at limit 1);
select t.as_server();
insert into public.protected_call_log (function_name, status, ip_address)
select 'os-plugins', 'denied', :'net2' from generate_series(1, 4);
select t.ok((select count(*) = 1 from public.scraper_alerts), 'another network starts its own count');
-- One signed-in account, whatever network it comes from.
insert into public.protected_call_log (function_name, status, caller_id, ip_address)
select 'mfa-recovery', 'denied', :'member'::uuid, case when n % 2 = 0 then :'net2' else null end from generate_series(1, 5) n;
select t.ok((select count(*) = 1 from public.scraper_alerts where provider_id = 'user:' || :'member'
    and message = '5 refused calls in 15 minutes from account ' || :'member' || ', the last to mfa-recovery'),
  'five refused calls by one account raise an alert that names the account');
-- A function deployed before this release still sends the address: it is not
-- kept, so those calls are not grouped and cannot name anyone.
delete from public.scraper_alerts;
delete from public.protected_call_log;
insert into public.protected_call_log (function_name, status, ip_address)
select 'gsc-resubmit-sitemap', 'denied', '203.0.113.9' from generate_series(1, 6);
select t.as_owner();
select t.ok((select count(*) = 6 and count(ip_address) = 0 from public.protected_call_log)
  and (select count(*) = 0 from public.scraper_alerts),
  'refused calls that arrive with an address are logged without it and raise no alert by address');
delete from public.protected_call_log;

-- ---------------------------------------------------------------------------
\echo == Signals are counted in the database (20270102120548)
-- ---------------------------------------------------------------------------
\set caller '00000000-0000-4000-8000-0000000000c1'
alter table public.protected_call_log disable trigger user;
insert into public.protected_call_log (function_name, status, caller_id, ip_address, created_at) values
  ('os-plugins', 'denied', :'caller', :'net1', now() - interval '10 minutes'),
  ('os-plugins', 'denied', :'caller', null, now() - interval '2 days'),
  ('os-plugins', 'denied', null, :'net1', now() - interval '20 minutes'),
  ('gsc-resubmit-sitemap', 'denied', null, :'net1', now() - interval '3 days'),
  ('gsc-resubmit-sitemap', 'denied', null, '203.0.113.9', now() - interval '4 days'),
  ('gsc-resubmit-sitemap', 'denied', null, null, now() - interval '5 days'),
  ('os-plugins', 'allowed', :'caller', :'net1', now() - interval '5 minutes'),
  ('os-plugins', 'denied', :'caller', :'net1', now() - interval '8 days');
alter table public.protected_call_log enable trigger user;
insert into public.scraper_alerts (provider_id, alert_type, message, acknowledged, created_at) values
  ('randox', 'broken_url', 'm', false, now() - interval '30 minutes'),
  ('randox', 'broken_url', 'm', false, now() - interval '6 days'),
  ('randox', 'broken_url', 'm', true, now() - interval '1 hour'),
  ('network:3fa9c2d4e1b0', 'denied_call_burst', 'm', false, now() - interval '2 hours');
insert into public.operational_alerts (source, entity_type, entity_name, is_resolved, last_seen_at) values
  ('sync', 'provider', 'lola', false, now() - interval '1 day'),
  ('sync', null, null, false, now() - interval '1 day'),
  ('sync', 'provider', 'lola', true, now() - interval '1 day'),
  ('sync', 'provider', 'lola', null, now() - interval '1 day');
insert into public.edge_function_logs (function_name, status, http_status, created_at) values
  ('mhc-page-scrape', 'error', 502, now() - interval '40 minutes'),
  ('mhc-page-scrape', 'error', null, now() - interval '50 minutes'),
  ('mhc-page-scrape', 'error', 401, now() - interval '3 days'),
  ('mhc-page-scrape', 'success', 500, now() - interval '3 days'),
  ('mhc-page-scrape', 'success', 404, now() - interval '3 days'),
  ('mhc-page-scrape', 'success', 200, now() - interval '3 days');
insert into public.cron_run_log (job_name, status, started_at) values
  ('cleanup_csp_reports', 'error', now() - interval '2 days'),
  ('cleanup_csp_reports', 'success', now() - interval '1 day');
insert into public.csp_reports (violated_directive, received_at)
select 'script-src-elem', now() - (n || ' minutes')::interval from generate_series(1, 2000) n;
insert into public.csp_reports (violated_directive, received_at) values
  (null, now() - interval '3 hours'), ('img-src', now() - interval '9 days');

select t.as_server();
create temp table week as select * from public.soc_signal_counts(now() - interval '7 days');
create temp table hour as select * from public.soc_signal_counts(now() - interval '1 hour');
select t.ok((select array_agg(source || ' | ' || entity || ' | ' || signals order by source, entity) from week) = array[
  'cron | cleanup_csp_reports | 1',
  'csp | csp | 1',
  'csp | script-src-elem | 2000',
  'edge-function | mhc-page-scrape | 4',
  'operational-alert | sync:?:? | 1',
  'operational-alert | sync:provider:lola | 1',
  'protected-call | 00000000-0000-4000-8000-0000000000c1 | 2',
  'protected-call | 203.0.113.9 | 1',
  'protected-call | network:3fa9c2d4e1b0 | 2',
  'protected-call | unknown | 1',
  'scraper-alert | network:3fa9c2d4e1b0:denied_call_burst | 1',
  'scraper-alert | randox:broken_url | 2'],
  'a week of signals is counted whole, each under the name soc-cluster gives it');
select t.ok((select signals = 2000 from week where source = 'csp' and entity = 'script-src-elem'),
  'a source with more rows than one read returns is still counted exactly');
select t.ok((select array_agg(source || ' | ' || entity || ' | ' || signals order by source, entity) from hour) = array[
  'csp | script-src-elem | 60',
  'edge-function | mhc-page-scrape | 2',
  'protected-call | 00000000-0000-4000-8000-0000000000c1 | 1',
  'protected-call | network:3fa9c2d4e1b0 | 1',
  'scraper-alert | randox:broken_url | 1'],
  'the last hour is counted the same way, a call that threw included');
select t.ok(t.error_of($$select * from public.soc_signal_counts(now() - interval '32 days')$$)
  = 'The start must be within the last 31 days'
  and t.error_of('select * from public.soc_signal_counts(null)') = 'The start must be within the last 31 days',
  'a start further back than the logs are kept, or none, is refused');
select t.sign_in(:'admin');
select t.ok(t.refused($$select * from public.soc_signal_counts(now() - interval '1 hour')$$), 'an admin session cannot call the count');
select t.as_visitor();
select t.ok(t.refused($$select * from public.soc_signal_counts(now() - interval '1 hour')$$), 'nor can a visitor');
select t.as_owner();

-- ---------------------------------------------------------------------------
\echo == The limiter counts rows (20270102120549)
-- ---------------------------------------------------------------------------
select t.as_server();
select t.ok(public.rate_limit_add('csp-report', :'net1', 200, 3600, 20), 'twenty rows are within a limit of 200');
select t.ok((select bool_and(public.rate_limit_add('csp-report', :'net1', 200, 3600, 20)) from generate_series(1, 9)),
  'and so are the next 180');
select t.ok(not public.rate_limit_add('csp-report', :'net1', 200, 3600, 1), 'row 201 in the hour is refused');
select t.ok(not public.rate_limit_add('csp-report', :'net1', 200, 3600, 20), 'and so is every request after it');
select t.ok(public.rate_limit_add('csp-report', :'net2', 200, 3600, 20), 'another network has its own count');
select t.ok(not public.rate_limit_add('csp-report', 'all-at-once', 200, 3600, 201), 'one request with more rows than the limit is refused');
select t.ok(public.rate_limit_add('shared', :'net1', 5, 60, 3) and public.rate_limit_hit('shared', :'net1', 5, 60)
  and public.rate_limit_hit('shared', :'net1', 5, 60) and not public.rate_limit_hit('shared', :'net1', 5, 60),
  'rows and single hits add to one counter');
select t.as_owner();
select t.ok((select count(*) = 1 and max(request_count) = 221 from public.api_rate_limits
  where endpoint = 'csp-report' and client_key = :'net1'), 'one counter row for each caller and hour, refused rows counted too');
select t.as_server();
select t.ok((select bool_and(t.error_of(format('select public.rate_limit_add(%L, %L, 200, 3600, %s)', 'csp-report', 'k', amount))
    = 'Invalid rate limit arguments') from unnest(array['0', '-1', '1001', 'null']) amount)
  and t.error_of($$select public.rate_limit_add('csp-report', 'k', 200, 3601, 1)$$) = 'Invalid rate limit arguments'
  and t.error_of($$select public.rate_limit_add('', 'k', 200, 3600, 1)$$) = 'Invalid rate limit arguments',
  'an amount, window or name out of range is refused');
select t.sign_in(:'admin');
select t.ok(t.refused($$select public.rate_limit_add('csp-report', 'k', 200, 3600, 1)$$), 'an admin session cannot move a counter');
select t.as_visitor();
select t.ok(t.refused($$select public.rate_limit_add('csp-report', 'k', 200, 3600, 1)$$), 'nor can a visitor');
select t.as_owner();

-- ---------------------------------------------------------------------------
\echo == The heat map's figures (20270102120551)
-- ---------------------------------------------------------------------------
select t.sign_in(:'admin');
select t.ok((select count(*) = 0 from public.admin_soc_incident_counts()), 'no active incident gives no row');
select t.as_owner();
insert into public.soc_incidents (cluster_key, source, entity, severity, status)
select 'csp::d' || n, 'csp', 'd' || n, 'low', 'open' from generate_series(1, 240) n;
insert into public.soc_incidents (cluster_key, source, entity, severity, status)
select 'edge-function::f' || n, 'edge-function', 'f' || n, 'high', 'open' from generate_series(1, 7) n;
insert into public.soc_incidents (cluster_key, source, entity, severity, status)
select 'edge-function::m' || n, 'edge-function', 'm' || n, 'medium', 'acknowledged' from generate_series(1, 3) n;
insert into public.soc_incidents (cluster_key, source, entity, severity, status)
select 'csp::r' || n, 'csp', 'r' || n, 'critical', case when n % 2 = 0 then 'resolved' else 'suppressed' end from generate_series(1, 40) n;
select t.sign_in(:'admin');
select t.ok((select array_agg(source || ' ' || severity || ' ' || incidents order by source, severity)
  from public.admin_soc_incident_counts()) = array['csp low 240', 'edge-function high 7', 'edge-function medium 3'],
  'active incidents are counted by source and severity, past the 200 a page lists, closed ones left out');
select t.sign_in(:'admin', 'aal1');
select t.ok(t.error_of('select * from public.admin_soc_incident_counts()') = 'Admin role required',
  'an admin without two-step sign-in is refused');
select t.sign_in(:'member');
select t.ok(t.error_of('select * from public.admin_soc_incident_counts()') = 'Admin role required', 'a member is refused');
select t.as_visitor();
select t.ok(t.refused('select * from public.admin_soc_incident_counts()'), 'a visitor cannot call it at all');
select t.as_owner();

-- ---------------------------------------------------------------------------
\echo == An incident and its history change together
-- ---------------------------------------------------------------------------
\set one '00000000-0000-4000-8000-0000000000c1'
insert into public.soc_incidents (id, cluster_key, source, severity) values (:'one', 'x::1', 'csp', 'high');
create function t.change(p_change text, p_note text default null) returns text language sql as $$
  select t.error_of(format('select public.admin_change_incident(%L, %L, %L)',
    '00000000-0000-4000-8000-0000000000c1', p_change, p_note)) $$;
create function t.history() returns text language sql as $$
  select string_agg(concat_ws(' ', event_type, detail ->> 'note', detail ->> 'reason'), ', ' order by created_at)
  from public.soc_incident_events where actor_id = '00000000-0000-4000-8000-0000000000a1' $$;
select t.sign_in(:'admin');
select t.ok(t.change('acknowledged') is null and t.change('assigned') is null
  and t.change('assigned') = 'Nothing changed: this incident is already assigned.'
  and t.change('resolved', ' The page was fixed ') is null, 'an admin acknowledges, takes once and resolves an incident');
select t.as_owner();
insert into public.soc_incidents (cluster_key, source, severity) values ('x::1', 'csp', 'high');
select t.sign_in(:'admin');
select t.ok(t.change('reopened', 'It is back') like 'Nothing changed: a newer incident with the same cause is open.%',
  'an incident whose cause has a newer open one is not reopened, and the answer says why');
select t.as_owner();
delete from public.soc_incidents where cluster_key = 'x::1' and id <> :'one';
select t.sign_in(:'admin');
select t.ok(t.change('acknowledged') = 'Nothing changed: this incident is now resolved.',
  'an incident closed since the list was read is not opened again by a press on Acknowledge');
select t.ok(t.change('assigned') = 'Nothing changed: this incident is now resolved.'
  and t.change('unassigned') = 'Nothing changed: this incident is now resolved.'
  and t.change('resolved', 'Once more') = 'Nothing changed: this incident is now resolved.',
  'nor is it given to anyone or resolved a second time');
select t.ok(t.change('reopened', ' ab ') = 'Say why, in at least 3 characters.'
  and t.change('reopened', null) = 'Say why, in at least 3 characters.', 'a reopening needs its reason');
select t.ok(t.change('suppressed', 'quiet') = 'This change is not known', 'nothing else can be asked for');
select t.as_owner();
select t.ok((select status = 'resolved' and assignee_id = :'admin' and acknowledged_by = :'admin' and resolved_by = :'admin'
  and acknowledged_at = now() and resolved_at = now() and resolution_note = 'The page was fixed' from public.soc_incidents where id = :'one'),
  'the incident holds who did what');
select t.sign_in(:'admin');
select t.ok(t.change('reopened', 'It is back') is null and t.change('unassigned') is null
  and t.change('unassigned') = 'Nothing changed: nobody is assigned to this incident.', 'it is reopened and let go once');
select t.ok(t.change('reopened', 'It is back') = 'Nothing changed: this incident is now open.',
  'an open incident is not reopened');
select t.as_owner();
select t.ok((select status = 'open' and assignee_id is null and resolved_at is null and resolved_by is null
  and resolution_note is null from public.soc_incidents where id = :'one'), 'a reopened incident is not resolved by anyone');
select t.ok(t.history() = 'acknowledged, assigned, resolved The page was fixed, reopened It is back, unassigned',
  'each change, and no refused one, has its line with the reason');
alter table public.soc_incident_events add constraint closed check (false) not valid;
select t.sign_in(:'admin');
select t.ok(t.change('acknowledged') is not null, 'a change whose line cannot be written');
select t.as_owner();
select t.ok((select status = 'open' from public.soc_incidents where id = :'one'), 'does not happen');
alter table public.soc_incident_events drop constraint closed;
select t.sign_in(:'admin');
select t.ok(t.change('resolved', repeat('long ', 2000)) is null and t.change('reopened', repeat('x', 10000)) is null,
  'a reason of 10,000 characters is kept');
select t.as_owner();
select t.sign_in(:'admin', 'aal1');
select t.ok(t.change('acknowledged') = 'Admin role required', 'an admin without two-step sign-in cannot change one');
select t.sign_in(:'member');
select t.ok(t.change('acknowledged') = 'Admin role required', 'nor can a member');
select t.as_visitor();
select t.ok(t.refused(format('select public.admin_change_incident(%L, %L)', :'one', 'acknowledged')), 'nor a visitor');
select t.as_owner();
-- The function refuses a visitor itself, with the same code, so ask for the right too.
select t.ok(not has_function_privilege('anon', 'public.admin_change_incident(uuid, text, text)', 'execute'),
  'who may not call it at all');
-- One session cannot show a race: without the lock, a change soc-cluster makes
-- between the check and the update would be written over.
select t.ok(pg_get_functiondef('public.admin_change_incident(uuid, text, text)'::regprocedure)
  ~ 'from public\.soc_incidents i where i\.id = p_id for update;', 'the incident is locked before it is checked');

rollback;
\echo ALL PASSED
