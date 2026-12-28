-- Which stored feed pages make a manual price sync fetch the feeds again.
-- Run through run-feed-list.sh only. Every scenario is rolled back.
\set ON_ERROR_STOP 1
select set_config('test.uid', '00000000-0000-4000-8000-000000000001', false),
       set_config('test.admin', 'on', false),
       set_config('request.jwt.claims', '{"aal":"aal2"}', false) \g /dev/null

-- run_case <label> <setup SQL> <provider> <feeds refetched> <first job waits, minutes>
create function pg_temp.run_case(label text, setup text, provider text, pages int, wait int) returns void language plpgsql as $$
declare v jsonb; v_pages int; v_wait int; v_sent int;
begin
  begin
    -- All eight pages, fetched ten minutes ago.
    insert into public.mhc_feed_requests (feed_url, request_id, requested_at)
      select url, 0, now() - interval '10 minutes' from public.expected_feeds;
    execute setup;
    truncate net.requests;
    v := public.admin_request_price_sync(provider);
    select count(*) into v_pages from net.requests where url like '%/products.json?%';
    select round(extract(epoch from min(run_after) - now()) / 60), count(*) filter (where sent_at is not null)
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
select pg_temp.run_case('today: eight fresh pages are fetched again, with a two-minute wait', 'select 1', 'clinilabs', 8, 2);
\else
select pg_temp.run_case('eight fresh pages are reused and the job goes out at once', 'select 1', 'clinilabs', 0, 0);
select pg_temp.run_case('pages 100 minutes old are still reused',
  $$update public.mhc_feed_requests set requested_at = now() - interval '100 minutes'$$, 'medichecks', 0, 0);
select pg_temp.run_case('pages over 100 minutes old are fetched again, with the two-minute wait',
  $$update public.mhc_feed_requests set requested_at = now() - interval '100 minutes 1 second'$$, 'medichecks', 8, 2);
select pg_temp.run_case('one old page is enough to fetch again',
  $$update public.mhc_feed_requests set requested_at = now() - interval '3 hours' where feed_url like '%goodbody%page=2'$$, 'clinilabs', 8, 2);
select pg_temp.run_case('one missing page is enough to fetch again',
  $$delete from public.mhc_feed_requests where feed_url like '%medichecks%page=3'$$, 'clinilabs', 8, 2);
select pg_temp.run_case('no stored pages: fetched, with the two-minute wait',
  'delete from public.mhc_feed_requests', 'clinilabs', 8, 2);
select pg_temp.run_case('a leftover page cannot stand in for a missing one',
  $$update public.mhc_feed_requests set feed_url = 'https://lolahealth.com/products.json?limit=250&page=1' where feed_url like '%medichecks%page=3'$$, 'clinilabs', 8, 2);
select pg_temp.run_case('an old leftover page of a provider that left is ignored',
  $$insert into public.mhc_feed_requests values ('https://lolahealth.com/products.json?limit=250&page=1', 0, now() - interval '9 days')$$, 'clinilabs', 0, 0);
select pg_temp.run_case('a provider without a Shopify feed never fetches them',
  'delete from public.mhc_feed_requests', 'randox', 0, 0);

-- Changing the list alone changes both the fetch and the check.
select pg_temp.run_case('a provider joins: its missing page is noticed and fetched',
  $$create or replace function public.mhc_shopify_feed_urls() returns text[] language sql immutable set search_path = '' as
    'select array(select url from public.expected_feeds) || ''https://new.example/products.json?limit=250&page=1''::text'$$, 'clinilabs', 9, 2);
select pg_temp.run_case('a provider leaves: the other pages stay enough',
  $$create or replace function public.mhc_shopify_feed_urls() returns text[] language sql immutable set search_path = '' as
    'select array(select url from public.expected_feeds where url not like ''%goodbody%'')';
    delete from public.mhc_feed_requests where feed_url like '%goodbody%'$$, 'clinilabs', 0, 0);
select pg_temp.run_case('a provider leaves: only the remaining six pages are fetched',
  $$create or replace function public.mhc_shopify_feed_urls() returns text[] language sql immutable set search_path = '' as
    'select array(select url from public.expected_feeds where url not like ''%goodbody%'')';
    delete from public.mhc_feed_requests$$, 'clinilabs', 6, 2);

do $$
begin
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
