-- Scenarios for the migrations 20270102120552 onwards. Raises on the first
-- wrong answer.
create function public.check_that(p_ok boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'FAIL %', p_label; end if;
  raise notice 'ok: %', p_label;
end $$;
create function public.breaks(p_sql text, p_state text) returns boolean
language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return sqlstate = p_state;
end $$;

-- ── 1. The daily counter ───────────────────────────────────────────────────
select check_that(
  (select count(*) = 1 and max(request_count) = 15 from public.api_rate_limits where endpoint = 'burst-daily'),
  'twenty hits in the same moment give one row at the limit of 15, none lost and none over');
select check_that(
  public.daily_limit_hit('t-daily', 'a', 2) = 1 and public.daily_limit_hit('t-daily', 'a', 2) = 2
  and public.daily_limit_hit('t-daily', 'a', 2) = 0 and public.daily_limit_hit('t-daily', 'a', 2) = 0,
  'hits count up to the limit, then answer 0');
select check_that(
  (select request_count = 2 from public.api_rate_limits where endpoint = 't-daily' and client_key = 'a'),
  'a refused hit is not added');
select check_that(public.daily_limit_hit('t-daily', 'b', 2) = 1, 'another caller has a count of their own');
update public.api_rate_limits set window_start = now() - interval '23 hours 59 minutes' where endpoint = 't-daily' and client_key = 'a';
select check_that(public.daily_limit_hit('t-daily', 'a', 2) = 0, 'the limit still holds a minute before the 24 hours end');
update public.api_rate_limits set window_start = now() - interval '24 hours' where endpoint = 't-daily' and client_key = 'a';
select check_that(
  public.daily_limit_hit('t-daily', 'a', 2) = 1
  and (select count(*) = 1 from public.api_rate_limits where endpoint = 't-daily' and client_key = 'a'),
  'after 24 hours the same row starts again at 1');
select check_that(
  breaks($$select public.daily_limit_hit('t', 'a', 2)$$, '22023')
  and breaks($$select public.daily_limit_hit('t-daily', '', 2)$$, '22023')
  and breaks($$select public.daily_limit_hit('t-daily', 'a', 0)$$, '22023')
  and breaks($$select public.daily_limit_hit(null, 'a', 2)$$, '22023'),
  'a name the hourly cleanup would drop, no caller and no limit are refused');
select check_that(
  has_function_privilege('service_role', 'public.daily_limit_hit(text, text, integer)', 'execute')
  and not has_function_privilege('anon', 'public.daily_limit_hit(text, text, integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.daily_limit_hit(text, text, integer)', 'execute'),
  'only the functions'' own role may count');

-- The comparison panels job is retired (20270102120559).
select check_that(
  (select array_agg(jobname) = array['another-job'] from cron.job),
  'the panels job is gone and no other job is');
select check_that(
  not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'live_comparison_panels')
  and not exists (
    select 1 from unnest(array['anon', 'authenticated']) r,
      unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
    where has_table_privilege(r, 'public.live_comparison_panels', p)),
  'a visitor and an account hold no right and no policy on the panels');
set role anon;
select check_that(breaks('select 1 from public.live_comparison_panels', '42501'), 'a visitor cannot read them');
reset role;
set role authenticated;
select check_that(
  breaks('select 1 from public.live_comparison_panels', '42501')
  and breaks('delete from public.live_comparison_panels', '42501'),
  'an account can neither read nor delete them');
reset role;
set role service_role;
select check_that((select count(*) = 26 from public.live_comparison_panels), 'the service role still reads all 26');
update public.live_comparison_panels set rows = rows where slug = 'panel-1';
reset role;
select check_that(
  (select count(*) = 26 from public.live_comparison_panels a join public.panels_before b on (a.id, a.slug, a.rows) = (b.id, b.slug, b.rows)),
  'every row is as it was');

do $$ begin raise notice 'ALL PASSED'; end $$;
