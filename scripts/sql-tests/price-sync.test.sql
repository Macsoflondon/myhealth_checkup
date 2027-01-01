\set ON_ERROR_STOP 1
-- Scenario checks for the manual price sync (20261018130000). Run by
-- run-price-sync.sh on a throwaway database.

create function pg_temp.check(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', what; end if;
  raise notice 'ok: %', what;
end $$;

create function pg_temp.raises(stmt text, state text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when others then
  return sqlstate = state;
end $$;

-- Jobs a request queued for one provider, in order.
create function pg_temp.jobs(p text) returns setof public.mhc_manual_runs language sql as $$
  select * from public.mhc_manual_runs where provider_id = p order by run_after, id
$$;

select set_config('test.uid', '00000000-0000-4000-8000-000000000001', false);

-- Access.
select set_config('test.admin', 'off', false);
select pg_temp.check(pg_temp.raises($$select public.admin_request_price_sync('randox')$$, '42501'), 'non-admin cannot request a sync');
select pg_temp.check(pg_temp.raises($$select public.admin_price_sync_status()$$, '42501'), 'non-admin cannot read sync status');
select set_config('test.admin', 'on', false);
select set_config('request.jwt.claims', '{"aal":"aal1"}', false);
select pg_temp.check(pg_temp.raises($$select public.admin_request_price_sync('randox')$$, '42501'), 'admin without two-step sign-in cannot request a sync');
select set_config('request.jwt.claims', '{}', false);
select pg_temp.check(pg_temp.raises($$select public.admin_request_price_sync('randox')$$, '42501'), 'session with no assurance level cannot request a sync');
select pg_temp.check((select count(*) from public.mhc_manual_runs) = 0, 'refused requests queue nothing');
select set_config('request.jwt.claims', '{"aal":"aal2"}', false);
select pg_temp.check(pg_temp.raises($$select public.admin_request_price_sync('tuli-health')$$, '22023'), 'unknown provider is refused');
select pg_temp.check(not has_function_privilege('anon', 'public.admin_request_price_sync(text)', 'execute'), 'anon cannot call the request RPC');
select pg_temp.check(has_function_privilege('authenticated', 'public.admin_request_price_sync(text)', 'execute'), 'signed-in users reach the RPC (it checks admin itself)');
select pg_temp.check(not has_function_privilege('authenticated', 'public.mhc_process_manual_runs()', 'execute'), 'browsers cannot run the queue processor');
select pg_temp.check(not has_table_privilege('authenticated', 'public.mhc_manual_runs', 'select'), 'browsers cannot read the queue table');

-- Randox: one job, no Shopify feed, sent straight away with the cron command.
select public.admin_request_price_sync('randox') as r1 \gset
select pg_temp.check((:'r1'::jsonb -> 'queued' -> 0 ->> 'provider_id') = 'randox', 'randox queued');
select pg_temp.check((:'r1'::jsonb ->> 'feeds_refreshing')::boolean = false, 'randox does not refresh Shopify feeds');
select pg_temp.check((select count(*) = 1 and bool_and(sent_at is not null and request_id is not null and error is null) from pg_temp.jobs('randox')), 'randox job sent at once');
select pg_temp.check((select url from net.requests order by id desc limit 1)
  = 'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/mhc-randox-scrape?limit=40', 'randox request is the scheduled one, no secret in the URL');
select pg_temp.check((select headers ->> 'x-mhc-sync-secret' from net.requests order by id desc limit 1)
  = 'test-secret', 'randox request carries the secret read in the database, in the header');
select pg_temp.check((select requested_by from pg_temp.jobs('randox')) = '00000000-0000-4000-8000-000000000001', 'request records who asked');

-- Asking again within 15 minutes is refused with the time to retry.
select public.admin_request_price_sync('randox') as r2 \gset
select pg_temp.check(jsonb_array_length(:'r2'::jsonb -> 'queued') = 0, 'second randox request queues nothing');
select pg_temp.check((:'r2'::jsonb -> 'skipped' -> 0 ->> 'reason') like 'A manual sync was requested at %. Try again after %.', 'second request says when to retry');

-- Medical Diagnosis: five batches three minutes apart, first one now.
select public.admin_request_price_sync('medical-diagnosis') as r3 \gset
select pg_temp.check((select count(*) from pg_temp.jobs('medical-diagnosis')) = 5, 'medical diagnosis queues five batches');
select pg_temp.check((select array_agg(round(extract(epoch from run_after - requested_at) / 60)::int order by run_after) from pg_temp.jobs('medical-diagnosis')) = array[0, 3, 6, 9, 12], 'batches keep the schedule''s three-minute spacing');
select pg_temp.check((select count(*) filter (where sent_at is not null) from pg_temp.jobs('medical-diagnosis')) = 1, 'only the first batch goes out now');
select public.admin_request_price_sync('medical-diagnosis') as r4 \gset
select pg_temp.check((:'r4'::jsonb -> 'skipped' -> 0 ->> 'reason') = 'A manual sync is already queued.', 'a provider with queued batches cannot be queued again');

-- The processor sends batches once they are due, and nothing early.
select pg_temp.check(public.mhc_process_manual_runs() = 0, 'processor sends nothing early');
update public.mhc_manual_runs set run_after = now() - interval '1 second'
  where provider_id = 'medical-diagnosis' and sent_at is null;
select pg_temp.check(public.mhc_process_manual_runs() = 4, 'processor sends the four due batches');
select pg_temp.check((select count(*) from net.requests where url like '%mhc-page-scrape?provider=medical-diagnosis&offset=%' and headers ->> 'x-mhc-sync-secret' = 'test-secret') = 5, 'all five medical diagnosis batch requests sent');

select pg_temp.check(not exists (select 1 from net.requests where url like '%secret=%'), 'no request puts a secret in its URL');

-- Medichecks with no feed copy: feeds fetched first, pages two minutes apart after that.
select public.admin_request_price_sync('medichecks') as r5 \gset
select pg_temp.check((:'r5'::jsonb ->> 'feeds_refreshing')::boolean, 'medichecks refreshes the Shopify feeds');
select pg_temp.check((select count(*) from net.requests where url like 'https://%/products.json?limit=250&page=%') = 8, 'all eight feed pages requested');
select pg_temp.check((select array_agg(round(extract(epoch from run_after - requested_at) / 60)::int order by run_after) from pg_temp.jobs('medichecks')) = array[2, 4, 6], 'medichecks pages wait for the feeds, two minutes apart');
select pg_temp.check((select count(*) filter (where sent_at is null) from pg_temp.jobs('medichecks')) = 3, 'no medichecks page goes out before the feeds');

-- Clinilabs with a fresh feed copy: sent at once, no second feed fetch.
insert into net._http_response (id, status_code, content)
  select request_id, 200, '{"products":[]}' from public.mhc_feed_requests;
update public.mhc_feed_requests set requested_at = now() - interval '10 minutes';
select count(*) as feeds_before from net.requests where url like '%products.json%' \gset
select public.admin_request_price_sync('clinilabs') as r6 \gset
select pg_temp.check((:'r6'::jsonb ->> 'feeds_refreshing')::boolean = false, 'a fresh feed copy is reused');
select pg_temp.check((select count(*) from net.requests where url like '%products.json%') = :feeds_before, 'no extra feed requests');
select pg_temp.check((select bool_and(sent_at is not null) from pg_temp.jobs('clinilabs')), 'clinilabs sent at once');

-- A provider synced by the schedule in the last 15 minutes is skipped.
insert into public.scrape_runs (provider_id, scraper_function, status, started_at, finished_at, tests_seen, tests_updated)
values ('lola-health', 'mhc-shopify-sync', 'success', now() - interval '5 minutes', now() - interval '4 minutes', 30, 2);
select public.admin_request_price_sync('lola-health') as r7 \gset
select pg_temp.check((:'r7'::jsonb -> 'skipped' -> 0 ->> 'reason') like 'Prices were synced at %. Try again after %.', 'recently synced provider is skipped');

-- A job whose cron command has changed shape is never replayed.
update cron.job set command = 'select 1' where jobname = 'mhc-lml';
select count(*) as reqs_before from net.requests \gset
select public.admin_request_price_sync('london-medical-laboratory') as r8 \gset
select pg_temp.check((select error from pg_temp.jobs('london-medical-laboratory')) = 'The scheduled job is missing or is not a price sync request.', 'tampered job is refused');
select pg_temp.check((select count(*) from net.requests) = :reqs_before, 'tampered job sends nothing');

-- A provider whose cron job is gone is reported, not queued.
select cron.unschedule('mhc-goodbody');
select public.admin_request_price_sync('goodbody-clinic') as r9 \gset
select pg_temp.check((:'r9'::jsonb -> 'skipped' -> 0 ->> 'reason') = 'Its scheduled sync job was not found.', 'missing job is reported');

-- Sync all: only providers not already queued, synced or cooling down.
select public.admin_request_price_sync(null) as r10 \gset
select pg_temp.check((select array_agg(x ->> 'provider_id' order by x ->> 'provider_id') from jsonb_array_elements(:'r10'::jsonb -> 'queued') x) = array['london-health-company', 'sports-blood-tests'], 'sync all queues only the eligible providers');
select pg_temp.check(jsonb_array_length(:'r10'::jsonb -> 'skipped') = 7, 'sync all lists the seven skipped providers');

-- Status.
insert into public.scrape_runs (provider_id, scraper_function, status, started_at, finished_at, tests_seen, tests_updated, tests_new, errors, metadata) values
  ('medichecks', 'mhc-medichecks-sync', 'partial', now() - interval '3 hours', now() - interval '3 hours', 250, 3, 1, '["one"]', '{"page": 1}'),
  ('medichecks', 'mhc-medichecks-sync', 'success', now() - interval '2 hours 56 minutes', now() - interval '2 hours 55 minutes', 250, 1, 0, '[]', '{"page": 2}'),
  ('medichecks', 'mhc-medichecks-sync', 'success', now() - interval '9 hours', now() - interval '9 hours', 999, 999, 0, '[]', '{"page": 1}');
insert into net._http_response (id, status_code)
  select request_id, 500 from pg_temp.jobs('clinilabs');
select public.mhc_process_manual_runs();
-- pg_net empties its table after six hours. The failure must stay.
delete from net._http_response where status_code = 500;
select public.admin_price_sync_status() as s \gset
select pg_temp.check(jsonb_array_length(:'s'::jsonb) = 9, 'status lists all nine providers');
select pg_temp.check((select x -> 'last_cycle' ->> 'status' from jsonb_array_elements(:'s'::jsonb) x where x ->> 'provider_id' = 'medichecks') = 'partial', 'latest cycle status is the worst of its runs');
select pg_temp.check((select (x -> 'last_cycle' ->> 'tests_seen')::int from jsonb_array_elements(:'s'::jsonb) x where x ->> 'provider_id' = 'medichecks') = 500, 'latest cycle sums only its own runs');
select pg_temp.check((select (x ->> 'queued_jobs')::int from jsonb_array_elements(:'s'::jsonb) x where x ->> 'provider_id' = 'medichecks') = 3, 'status shows queued medichecks pages');
select pg_temp.check((select (x ->> 'active_tests')::int from jsonb_array_elements(:'s'::jsonb) x where x ->> 'provider_id' = 'randox') = 3, 'status counts active tests only');
select pg_temp.check((select x ->> 'last_request_failure' from jsonb_array_elements(:'s'::jsonb) x where x ->> 'provider_id' = 'clinilabs') = 'The sync had a fault.', 'a failed manual request still shows after pg_net has dropped the answer');
select pg_temp.check((select (x ->> 'next_scheduled_at')::timestamptz > now() and (x ->> 'next_scheduled_at')::timestamptz <= now() + interval '6 hours'
  from jsonb_array_elements(:'s'::jsonb) x where x ->> 'provider_id' = 'randox'), 'next scheduled run is within six hours');
select pg_temp.check((select extract(minute from (x ->> 'next_scheduled_at')::timestamptz at time zone 'UTC') = 14 and extract(hour from (x ->> 'next_scheduled_at')::timestamptz at time zone 'UTC')::int % 6 = 0
  from jsonb_array_elements(:'s'::jsonb) x where x ->> 'provider_id' = 'randox'), 'randox next run lands on its cron slot (:14 of a six-hour hour)');

-- A cycle is only Synced when every run in it finished and succeeded.
create function pg_temp.cycle_status(p text) returns text language sql as $$
  select x -> 'last_cycle' ->> 'status'
  from jsonb_array_elements(public.admin_price_sync_status()) x
  where x ->> 'provider_id' = p
$$;
insert into public.scrape_runs (provider_id, scraper_function, status, started_at, finished_at, metadata) values
  -- One page of three still running, two minutes in.
  ('lola-health', 'mhc-shopify-sync', 'success', now() - interval '3 minutes', now() - interval '2 minutes', '{"page": 1}'),
  ('lola-health', 'mhc-shopify-sync', 'running', now() - interval '2 minutes', null, '{"page": 2}'),
  -- One page cut off: it has been running for half an hour.
  ('goodbody-clinic', 'mhc-shopify-sync', 'running', now() - interval '30 minutes', null, '{"page": 3}'),
  ('goodbody-clinic', 'mhc-shopify-sync', 'success', now() - interval '29 minutes', now() - interval '28 minutes', '{"page": 4}'),
  -- A provider read in one run that never finished.
  ('randox', 'mhc-randox-scrape', 'running', now() - interval '5 hours', null, '{"page": 5}'),
  -- A status this function does not know.
  ('clinilabs', 'mhc-page-scrape', 'success', now() - interval '4 minutes', now() - interval '3 minutes', '{"page": 6}'),
  ('clinilabs', 'mhc-page-scrape', 'skipped', now() - interval '3 minutes', now() - interval '3 minutes', '{"page": 7}'),
  -- Every run finished and succeeded.
  ('london-medical-laboratory', 'mhc-lml-scrape', 'success', now() - interval '4 minutes', now() - interval '3 minutes', '{"page": 8}'),
  ('london-medical-laboratory', 'mhc-lml-scrape', 'success', now() - interval '3 minutes', now() - interval '2 minutes', '{"page": 9}');
select pg_temp.check(pg_temp.cycle_status('lola-health') = 'running', 'a cycle with a run in progress is running, not synced');
select pg_temp.check(pg_temp.cycle_status('goodbody-clinic') = 'error', 'a cycle with a run cut off is an error, not synced');
select pg_temp.check(pg_temp.cycle_status('randox') = 'error', 'a single run that never finished is an error');
select pg_temp.check(pg_temp.cycle_status('clinilabs') = 'error', 'an unknown run status is never a success');
select pg_temp.check(pg_temp.cycle_status('london-medical-laboratory') = 'success', 'a cycle of finished, successful runs is a success');
select pg_temp.check(pg_temp.cycle_status('medichecks') = 'partial', 'a partial run still makes the cycle partial');

-- A sync repeated by hand counts once, and old price functions never count.
create function pg_temp.cycle(p text) returns jsonb language sql as $$
  select x -> 'last_cycle' from jsonb_array_elements(public.admin_price_sync_status()) x where x ->> 'provider_id' = p
$$;
select pg_temp.check(pg_temp.cycle('medichecks') ->> 'problem' = 'one' and pg_temp.cycle('lola-health') -> 'problem' = 'null',
  'the status says what went wrong, and nothing when nothing did');
-- The sync wrote no price, and says so after a page it could not read.
insert into public.scrape_runs (provider_id, scraper_function, status, started_at, finished_at, tests_seen, errors, metadata) values
  ('randox', 'mhc-randox-scrape', 'partial', now() - interval '2 minutes', now(), 14, '[{"message": "the page answered HTTP 503"}]', '{"page": 1}'),
  ('randox', 'mhc-randox-scrape', 'partial', now() - interval '1 minute', now(), 14, '[{"message": "a page gave nothing"}, {"message": "4 of 7 prices are over 3 times higher or lower than the ones we hold: their format may have changed, so no price was written and no test was added"}]', '{"page": 2}');
select pg_temp.check(pg_temp.cycle('randox') ->> 'problem' like '4 of 7 prices%no price was written%' and (pg_temp.cycle('randox') ->> 'errors')::int = 3,
  'a sync that held its prices back says that before anything else');
delete from public.scrape_runs;
insert into public.scrape_runs (provider_id, scraper_function, status, started_at, finished_at, tests_seen, tests_updated, tests_new, metadata) values
  ('london-medical-laboratory', 'mhc-lml-scrape', 'success', now() - interval '60 minutes', now() - interval '59 minutes', 36, 35, 1, '{"offset": 0}'),
  ('london-medical-laboratory', 'mhc-lml-scrape', 'success', now() - interval '44 minutes', now() - interval '43 minutes', 37, 36, 1, '{"offset": 0}'),
  ('randox', 'mhc-randox-scrape', 'success', now() - interval '60 minutes', now() - interval '59 minutes', 30, 30, 0, '{"offset": 0}'),
  ('randox', 'mhc-randox-scrape', 'success', now() - interval '50 minutes', now() - interval '49 minutes', 14, 14, 0, '{"offset": 40}'),
  ('randox', 'randox-scraper', 'error', now() - interval '5 minutes', now() - interval '4 minutes', 999, 0, 0, null),
  ('randox', 'mhc-image-sync', 'error', now() - interval '5 minutes', now() - interval '4 minutes', 999, 0, 0, null);
insert into public.provider_price_changes (provider_id, changed_at) values
  ('london-medical-laboratory', now() - interval '43 minutes 30 seconds'),
  ('london-medical-laboratory', now() - interval '3 days'),
  ('randox', now() - interval '2 minutes');
select pg_temp.check((pg_temp.cycle('london-medical-laboratory') ->> 'tests_seen')::int = 37 and (pg_temp.cycle('london-medical-laboratory') ->> 'tests_new')::int = 1 and (pg_temp.cycle('london-medical-laboratory') ->> 'runs')::int = 1, 'a sync repeated within 40 minutes counts once');
select pg_temp.check((pg_temp.cycle('randox') ->> 'tests_seen')::int = 44 and pg_temp.cycle('randox') ->> 'status' = 'success', 'both parts of a catalogue count, and an old price function or picture run does not');
select pg_temp.check((pg_temp.cycle('london-medical-laboratory') ->> 'prices_changed')::int = 1 and (pg_temp.cycle('randox') ->> 'prices_changed')::int = 0, 'prices changed are the changes recorded during the sync');
select pg_temp.check((select count(*) from jsonb_array_elements(public.admin_price_sync_status()) x where x -> 'last_cycle' = 'null'::jsonb) = 7, 'a provider with no price sync has no last sync');
delete from public.mhc_manual_runs;
select public.admin_request_price_sync('randox') as r11 \gset
select pg_temp.check(jsonb_array_length(:'r11'::jsonb -> 'queued') = 1, 'a run of an old price function does not hold back a manual sync');

-- A request that got no answer: a failure only when no sync began.
insert into net._http_response (id, status_code, timed_out) select request_id, null, true from pg_temp.jobs('randox');
select public.mhc_process_manual_runs();
select pg_temp.check((select x ->> 'last_request_failure' from jsonb_array_elements(public.admin_price_sync_status()) x where x ->> 'provider_id' = 'randox') = 'The request timed out.', 'a request that timed out with no sync is a failure');
insert into public.scrape_runs (provider_id, scraper_function, status, started_at, metadata) values ('randox', 'mhc-randox-scrape', 'running', now() + interval '1 second', '{"offset": 0}');
select pg_temp.check((select (x ->> 'last_request_failed_jobs')::int = 0 and x ->> 'last_request_failure' is null from jsonb_array_elements(public.admin_price_sync_status()) x where x ->> 'provider_id' = 'randox'), 'a request that timed out while its sync works is not a failure');

-- One request that cannot be sent is recorded, and the others still go.
delete from public.mhc_manual_runs;
delete from net.requests;
create function pg_temp.queue(p text, j text, late interval) returns void language sql as $$
  insert into public.mhc_manual_runs (provider_id, job_name, run_after) values (p, j, now() - late)
$$;
create or replace function public.mhc_sync_secret() returns text language plpgsql stable as $$
begin raise exception 'the sync secret has no Vault entry'; end $$;
select pg_temp.queue('randox', 'mhc-randox', '2 minutes');
select pg_temp.check(public.mhc_process_manual_runs() = 0, 'a request that cannot be sent does not break the queue');
select pg_temp.check((select error = 'The database could not send the request.' and sent_at is not null from pg_temp.jobs('randox')), 'the row leaves the queue with a reason');
create or replace function public.mhc_sync_secret() returns text language sql stable as $$ select 'test-secret' $$;
select pg_temp.queue('sports-blood-tests', 'mhc-edge', '31 minutes');
select pg_temp.queue('medichecks', 'mhc-medichecks-p1', '29 minutes');
select pg_temp.check(public.mhc_process_manual_runs() = 1, 'a request under 30 minutes late is sent');
select pg_temp.check((select error like 'It waited more than 30 minutes%' and request_id is null from pg_temp.jobs('sports-blood-tests')), 'an older one is dropped with a reason');
select pg_temp.check((select count(*) from net.requests) = 1, 'nothing late reaches a provider');

-- The newest sync and the newest request decide, whatever older ones are kept.
delete from public.mhc_manual_runs;
delete from public.scrape_runs;
insert into public.scrape_runs (provider_id, scraper_function, status, started_at, finished_at, tests_seen, metadata) values
  ('randox', 'mhc-randox-scrape', 'success', now() - interval '6 hours', now() - interval '5 hours 59 minutes', 7, '{"offset": 80}'),
  ('randox', 'mhc-randox-scrape', 'success', now() - interval '14 minutes', now() - interval '13 minutes', 30, '{"offset": 0}'),
  ('randox', 'mhc-randox-scrape', 'success', now() - interval '12 minutes', now() - interval '9 minutes', 14, '{"offset": 40}');
select pg_temp.check((select (c ->> 'tests_seen')::int = 44 and (c ->> 'runs')::int = 2
  and (c ->> 'started_at')::timestamptz between now() - interval '15 minutes' and now() - interval '13 minutes'
  and (c ->> 'finished_at')::timestamptz > now() - interval '10 minutes' from pg_temp.cycle('randox') c),
  'the last sync runs from its first start to its last end, and a part only an older one had is not in it');
select pg_temp.check((public.admin_request_price_sync('randox') -> 'skipped' -> 0 ->> 'reason') like 'Prices were synced at %', 'a sync twelve minutes ago holds one back though an older one is kept');
delete from public.scrape_runs;
insert into public.mhc_manual_runs (provider_id, job_name, requested_at, run_after, sent_at) values
  ('randox', 'mhc-randox', now() - interval '2 days', now() - interval '2 days', now() - interval '2 days'),
  ('randox', 'mhc-randox', now() - interval '14 minutes', now() - interval '14 minutes', now() - interval '14 minutes');
select pg_temp.check((public.admin_request_price_sync('randox') -> 'skipped' -> 0 ->> 'reason') like 'A manual sync was requested at %', 'so does a request fourteen minutes ago');
-- A feed page asked for ten minutes ago that left no copy is fetched again. One asked for a minute ago is waited for.
delete from net._http_response;
update public.mhc_feed_requests set requested_at = now() - interval '1 minute';
select pg_temp.check((public.admin_request_price_sync('clinilabs') ->> 'feeds_refreshing')::boolean = false
  and (select bool_and(run_after > now() + interval '50 seconds') from pg_temp.jobs('clinilabs')), 'a fetch a minute old has its two minutes, and the sync waits for it');
delete from public.mhc_manual_runs;
update public.mhc_feed_requests set requested_at = now() - interval '10 minutes';
select pg_temp.check((public.admin_request_price_sync('clinilabs') ->> 'feeds_refreshing')::boolean, 'a page that left no copy is fetched again');

select pg_temp.check((select count(*) from cron.job where jobname = 'mhc-manual-runs' and schedule = '* * * * *') = 1, 'queue processor scheduled every minute');
\echo ALL PASSED
