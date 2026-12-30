-- Assertions for the growth migrations 20261231170000 onwards: click limits,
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

rollback;
do $$ begin raise notice 'ALL TESTS PASSED'; end $$;
