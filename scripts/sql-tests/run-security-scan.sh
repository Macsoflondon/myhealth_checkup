#!/usr/bin/env bash
# Checks public.security_scan_facts() (migration 20261229150400) on a throwaway
# database: each kind of finding appears when it should, and only the service
# role may ask.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-security-scan.sh
# Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${SECURITY_SCAN_TEST_DB:-security_scan_test}"
export PGOPTIONS="-c client_min_messages=notice"

psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}" 2>/dev/null
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

psql -d "${DB}" -q -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema private;
create schema storage;
create table storage.buckets (id text primary key, public boolean);
SQL
for _ in 1 2; do
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f supabase/migrations/20261229150400_security_scan_reads_the_catalogue.sql >/dev/null
done
psql -d "${DB}" -q -v ON_ERROR_STOP=1 2>&1 <<'SQL' | grep -E "ok:|FAIL|ERROR|ALL PASSED"
create function pg_temp.check_that(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', what; end if;
  raise notice 'ok: %', what;
end $$;
select pg_temp.check_that(public.security_scan_facts() = '{"tables": 0, "public_buckets": [], "tables_without_rls": [], "tables_without_policies": [], "definer_functions_without_path": []}', 'an empty database has no finding');
create table public.open_table (id int);
create table public.closed_table (id int); alter table public.closed_table enable row level security;
create table public.good_table (id int); alter table public.good_table enable row level security;
create policy p on public.good_table for select using (true);
create view public.a_view as select 1 as x;
create function public.loose() returns int language sql security definer as 'select 1';
create function private.fixed() returns int language sql security definer set search_path = '' as 'select 1';
create function public.caller_rights() returns int language sql as 'select 1';
insert into storage.buckets values ('test-results', true), ('videos', false);
select public.security_scan_facts() as f \gset
select pg_temp.check_that(:'f'::jsonb -> 'tables_without_rls' = '["open_table"]', 'a table without row security is found, a view is not a table');
select pg_temp.check_that(:'f'::jsonb -> 'tables_without_policies' = '["closed_table"]', 'a table nobody can read is found');
select pg_temp.check_that(:'f'::jsonb -> 'definer_functions_without_path' = '["loose"]', 'a function with owner rights and no fixed path is found');
select pg_temp.check_that(:'f'::jsonb -> 'public_buckets' = '["test-results"]', 'a public file store is found');
select pg_temp.check_that(has_function_privilege('service_role', 'public.security_scan_facts()', 'execute')
  and not has_function_privilege('authenticated', 'public.security_scan_facts()', 'execute')
  and not has_function_privilege('anon', 'public.security_scan_facts()', 'execute'), 'only the service role may ask');
\echo ALL PASSED
SQL
