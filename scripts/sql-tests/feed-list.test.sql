-- Which stored feed pages make a manual price sync fetch the feeds again.
-- Run through run-feed-list.sh only. Every scenario is rolled back.
\set ON_ERROR_STOP 1
select set_config('test.uid', '00000000-0000-4000-8000-000000000001', false),
       set_config('test.admin', 'on', false),
       set_config('request.jwt.claims', '{"aal":"aal2"}', false) \g /dev/null

-- run_case <label> <setup SQL> <provider> <feeds refetched> <first job waits, seconds>
create function pg_temp.run_case(label text, setup text, provider text, pages int, wait int) returns void language plpgsql as $$
declare v jsonb; v_pages int; v_wait int; v_sent int;
begin
  begin
    -- All eight pages, fetched ten minutes ago and answered with JSON.
    insert into public.mhc_feed_requests (feed_url, request_id, requested_at)
      select url, 900000 + row_number() over (order by url), now() - interval '10 minutes' from public.expected_feeds;
    insert into net._http_response (id, status_code, content)
      select request_id, 200, '{"products":[]}' from public.mhc_feed_requests;
    execute setup;
    truncate net.requests;
    v := public.admin_request_price_sync(provider);
    select count(*) into v_pages from net.requests where url like '%/products.json?%';
    select round(extract(epoch from min(run_after) - now())), count(*) filter (where sent_at is not null)
      into v_wait, v_sent from public.mhc_manual_runs where provider_id = provider;
    raise exception 'rollback' using errcode = 'P0999',
      detail = format('%s,%s,%s,%s', v_pages, v_wait, (v ->> 'feeds_refreshing')::boolean, v_sent > 0);
  exception when sqlstate 'P0999' then
    declare v_got text; begin
      get stacked diagnostics v_got = pg_exception_detail;
      if v_got <> format('%s,%s,%s,%s', pages, wait, pages > 0, wait = 0) then
        raise exception 'FAIL: % (pages,wait,refreshing,sent now: %)', label, v_got;
      end if;
    end;
  end;
  raise notice 'ok: %', label;
end $$;

\if :fault
select pg_temp.run_case('today: eight fresh pages are fetched again, with a two-minute wait', 'select 1', 'clinilabs', 8, 120);
\else
select pg_temp.run_case('eight fresh pages are reused and the job goes out at once', 'select 1', 'clinilabs', 0, 0);
select pg_temp.run_case('pages 100 minutes old are still reused',
  $$update public.mhc_feed_requests set requested_at = now() - interval '100 minutes'$$, 'medichecks', 0, 0);
select pg_temp.run_case('pages over 100 minutes old are fetched again, with the two-minute wait',
  $$update public.mhc_feed_requests set requested_at = now() - interval '100 minutes 1 second'$$, 'medichecks', 8, 120);
select pg_temp.run_case('one old page is enough to fetch again',
  $$update public.mhc_feed_requests set requested_at = now() - interval '3 hours' where feed_url like '%goodbody%page=2'$$, 'clinilabs', 8, 120);
select pg_temp.run_case('one missing page is enough to fetch again',
  $$delete from public.mhc_feed_requests where feed_url like '%medichecks%page=3'$$, 'clinilabs', 8, 120);
select pg_temp.run_case('no stored pages: fetched, with the two-minute wait',
  'delete from public.mhc_feed_requests', 'clinilabs', 8, 120);
select pg_temp.run_case('a leftover page cannot stand in for a missing one',
  $$update public.mhc_feed_requests set feed_url = 'https://lolahealth.com/products.json?limit=250&page=1' where feed_url like '%medichecks%page=3'$$, 'clinilabs', 8, 120);
select pg_temp.run_case('an old leftover page of a provider that left is ignored',
  $$insert into public.mhc_feed_requests values ('https://lolahealth.com/products.json?limit=250&page=1', 0, now() - interval '9 days')$$, 'clinilabs', 0, 0);
select pg_temp.run_case('a provider without a Shopify feed never fetches them',
  'delete from public.mhc_feed_requests', 'randox', 0, 0);

select pg_temp.run_case('Lola reads its own site: three-hour-old pages mean no fetch and no wait',
  $$update public.mhc_feed_requests set requested_at = now() - interval '3 hours'$$, 'lola-health', 0, 0);

-- A page that was fetched but holds nothing the syncs can read.
select pg_temp.run_case('20 seconds after a fetch with no replies yet: no second fetch, and the job waits out the two minutes',
  $$update public.mhc_feed_requests set requested_at = now() - interval '20 seconds'; delete from net._http_response$$, 'clinilabs', 0, 100);
select pg_temp.run_case('pages requested exactly two minutes ago with good replies: the job goes out at once',
  $$update public.mhc_feed_requests set requested_at = now() - interval '2 minutes'$$, 'clinilabs', 0, 0);
select pg_temp.run_case('every page answered 429: all fetched again',
  $$update net._http_response set status_code = 429$$, 'clinilabs', 8, 120);
select pg_temp.run_case('one page with no reply after ten minutes is enough to fetch again',
  $$delete from net._http_response where id = (select request_id from public.mhc_feed_requests where feed_url like '%clinilabs%')$$, 'clinilabs', 8, 120);
select pg_temp.run_case('one page answered 200 with HTML is enough to fetch again',
  $$update net._http_response set content = '<!doctype html><title>Checking</title>' where id = (select request_id from public.mhc_feed_requests where feed_url like '%goodbody%page=1')$$, 'clinilabs', 8, 120);
select pg_temp.run_case('one page answered 429 among good ones is enough to fetch again',
  $$update net._http_response set status_code = 429 where id = (select request_id from public.mhc_feed_requests where feed_url like '%medichecks%page=2')$$, 'clinilabs', 8, 120);

-- Changing the list alone changes both the fetch and the check.
select pg_temp.run_case('a provider joins: its missing page is noticed and fetched',
  $$create or replace function public.mhc_shopify_feed_urls() returns text[] language sql immutable set search_path = '' as
    'select array(select url from public.expected_feeds) || ''https://new.example/products.json?limit=250&page=1''::text'$$, 'clinilabs', 9, 120);
select pg_temp.run_case('a provider leaves: the other pages stay enough',
  $$create or replace function public.mhc_shopify_feed_urls() returns text[] language sql immutable set search_path = '' as
    'select array(select url from public.expected_feeds where url not like ''%goodbody%'')';
    delete from public.mhc_feed_requests where feed_url like '%goodbody%'$$, 'clinilabs', 0, 0);
select pg_temp.run_case('a provider leaves: only the remaining six pages are fetched',
  $$create or replace function public.mhc_shopify_feed_urls() returns text[] language sql immutable set search_path = '' as
    'select array(select url from public.expected_feeds where url not like ''%goodbody%'')';
    delete from public.mhc_feed_requests$$, 'clinilabs', 6, 120);

do $$
begin
  if (select count(distinct provider_id) from public.mhc_price_sync_jobs() where reads_shopify_feed)
     is distinct from (select count(distinct split_part(u, '/', 3)) from unnest(public.mhc_shopify_feed_urls()) u) then
    raise exception 'FAIL: providers marked as reading a Shopify feed must match the shops in the list';
  end if;
  raise notice 'ok: as many providers read a Shopify feed as there are shops in the list';
  if (select array_agg(proname::text) from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%/products.json?%')
     is distinct from array['mhc_shopify_feed_urls'] then
    raise exception 'FAIL: feed pages must be listed in mhc_shopify_feed_urls() only';
  end if;
  if has_function_privilege('anon', 'public.mhc_shopify_feed_urls()', 'execute')
     or has_function_privilege('authenticated', 'public.mhc_shopify_feed_urls()', 'execute')
     or not has_function_privilege('service_role', 'public.mhc_shopify_feed_urls()', 'execute') then
    raise exception 'FAIL: only service_role may call mhc_shopify_feed_urls()';
  end if;
  raise notice 'ok: one list, not callable from the browser';
end $$;
\endif
