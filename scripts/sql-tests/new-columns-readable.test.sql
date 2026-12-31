-- Scenarios for 20261231224602_new_test_columns_stay_readable.sql.
-- Run through run-new-columns-readable.sh only. Never load into a real project.
\set ON_ERROR_STOP 1
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
grant usage on schema public to anon, authenticated;

create function pg_temp.reads(p_role text, p_column text) returns boolean language sql as
$$ select has_column_privilege(p_role, 'public.provider_tests', p_column, 'select') $$;

-- The table as live holds it, in short: every visitor may read every column.
create table public.provider_tests (
  id int primary key, test_name text,
  trustpilot_rating numeric, trustpilot_review_count int, trustpilot_last_checked timestamptz);
grant select on public.provider_tests to anon, authenticated;

-- 1. The draft first, this release second.
-- What the draft leaves: no grant on the whole table, one on each column it shows.
revoke select on public.provider_tests from anon, authenticated;
grant select (id, test_name) on public.provider_tests to anon, authenticated;
-- The release's columns, as 20261231224538 and 20261231224540 add them.
alter table public.provider_tests
  add column earlier_slugs text[] not null default '{}',
  add column biomarker_count_qualifier text,
  add column food_count integer;
do $$
begin
  if pg_temp.reads('anon', 'earlier_slugs') or pg_temp.reads('authenticated', 'food_count') then
    raise exception 'FAIL: the scenario is wrong: a column added after the draft is readable already';
  end if;
  raise notice 'ok: a column added after the draft is private until it is granted';
end $$;
\i :migration
\i :migration
do $$
declare
  v_column text;
begin
  foreach v_column in array array['earlier_slugs', 'biomarker_count_qualifier', 'food_count', 'id', 'test_name'] loop
    if not pg_temp.reads('anon', v_column) or not pg_temp.reads('authenticated', v_column) then
      raise exception 'FAIL: a visitor cannot read %', v_column;
    end if;
  end loop;
  foreach v_column in array array['trustpilot_rating', 'trustpilot_review_count', 'trustpilot_last_checked'] loop
    if pg_temp.reads('anon', v_column) or pg_temp.reads('authenticated', v_column) then
      raise exception 'FAIL: the file gave a visitor %', v_column;
    end if;
  end loop;
  if has_table_privilege('anon', 'public.provider_tests', 'select') then
    raise exception 'FAIL: the file gave a visitor the whole table back';
  end if;
  raise notice 'ok: draft first: a visitor reads the three new columns, and the score columns stay private';
end $$;
set role anon;
select earlier_slugs, biomarker_count_qualifier, food_count, id, test_name from public.provider_tests;
reset role;

-- 2. This release first, the draft second.
drop table public.provider_tests;
create table public.provider_tests (
  id int primary key, test_name text,
  trustpilot_rating numeric, trustpilot_review_count int, trustpilot_last_checked timestamptz,
  earlier_slugs text[] not null default '{}', biomarker_count_qualifier text, food_count integer);
grant select on public.provider_tests to anon, authenticated;
\i :migration
do $$
begin
  if not has_table_privilege('anon', 'public.provider_tests', 'select')
    or not pg_temp.reads('anon', 'trustpilot_rating') then
    raise exception 'FAIL: the file took access away';
  end if;
  raise notice 'ok: release first: nothing a visitor reads today changes';
end $$;
-- The draft, as it is written: every column but the three, by name.
do $$
declare
  v_public text;
begin
  select string_agg(quote_ident(attname), ', ' order by attnum) into v_public
  from pg_attribute
  where attrelid = 'public.provider_tests'::regclass and attnum > 0 and not attisdropped
    and attname <> all (array['trustpilot_rating', 'trustpilot_review_count', 'trustpilot_last_checked']);
  revoke select on public.provider_tests from anon, authenticated;
  execute format('grant select (%s) on public.provider_tests to anon, authenticated', v_public);
  if not pg_temp.reads('anon', 'earlier_slugs') or not pg_temp.reads('anon', 'food_count')
    or not pg_temp.reads('authenticated', 'biomarker_count_qualifier') or pg_temp.reads('anon', 'trustpilot_rating') then
    raise exception 'FAIL: after the draft the columns are not as it means them';
  end if;
  raise notice 'ok: release first: the draft then grants the new columns itself and hides the scores';
end $$;
\echo 'ok: ALL PASSED'
