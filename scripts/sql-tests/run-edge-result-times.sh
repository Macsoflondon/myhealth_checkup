#!/usr/bin/env bash
# Replays migration 20261229160300 (EDGE result times) twice on a throwaway
# database and checks which rows it changes.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-edge-result-times.sh
# Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${EDGE_RESULT_TIMES_TEST_DB:-edge_result_times_test}"

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

psql -d "${DB}" -q -v ON_ERROR_STOP=1 <<'SQL'
create table public.provider_tests (
  test_name text primary key, provider_id text not null, turnaround_raw text,
  turnaround_days_text text, turnaround_not_stated boolean
);
insert into public.provider_tests values
  ('in', 'sports-blood-tests', 'Results in 3 working days', null, false),
  ('within', 'sports-blood-tests', 'Results within 2 working days', '', false),
  ('own text', 'sports-blood-tests', 'Results in 2 working days', '5 working days', false),
  ('not stated', 'sports-blood-tests', 'Results in 2 working days', null, true),
  ('no time', 'sports-blood-tests', 'Results sent to the EDGE app', null, false),
  ('more words', 'sports-blood-tests', 'Results in 2 working days](https://example.com', null, false),
  ('nothing', 'sports-blood-tests', null, null, null),
  ('other provider', 'randox', 'Results in 2 working days', null, false);
SQL
for pass in 1 2; do
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f supabase/migrations/20261229160300_edge_result_times_shown.sql
done
psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 <<'SQL'
do $$
declare got text;
begin
  select string_agg(test_name || '=' || coalesce(turnaround_days_text, '-'), ', ' order by test_name)
    into got from public.provider_tests;
  if got is distinct from 'in=Results in 3 working days, more words=-, no time=-, not stated=-, nothing=-, other provider=-, own text=5 working days, within=Results within 2 working days'
  then raise exception 'FAIL %', got; end if;
  raise notice 'ok: EDGE result times are copied as written, and nothing else changes';
end $$;
SQL
