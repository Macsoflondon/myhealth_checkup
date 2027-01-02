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
  test_name text primary key, provider_id text not null, url text,
  turnaround_raw text, turnaround_days_text text, turnaround_not_stated boolean,
  turnaround_days integer, turnaround_hours integer
);
insert into public.provider_tests values
  -- The two rows whose page states another time than the row held.
  ('testosterone', 'sports-blood-tests',
   'https://www.sportsbloodtests.co.uk/blood-tests/hormones/advanced-testosterone/',
   'Results in 3 working days', null, false, 3, 72),
  ('red-s', 'sports-blood-tests',
   'https://www.sportsbloodtests.co.uk/blood-tests/hormones/myform-reds/',
   'Results in 2 working days', null, false, 2, 48),
  -- The same products once a later sync has written another time: left alone.
  ('testosterone, newer', 'sports-blood-tests',
   'https://www.sportsbloodtests.co.uk/blood-tests/hormones/advanced-testosterone/',
   'Results in 1 working day', null, false, 1, 24),
  ('red-s, newer', 'sports-blood-tests',
   'https://www.sportsbloodtests.co.uk/blood-tests/hormones/myform-reds/',
   'Results in 4 working days', '4 working days', false, 4, 96),
  -- Another product that states three days keeps them.
  ('in', 'sports-blood-tests', 'https://www.sportsbloodtests.co.uk/blood-tests/other/',
   'Results in 3 working days', null, false, 3, 72),
  ('within', 'sports-blood-tests', null, 'Results within 2 working days', '', false, 2, 48),
  ('own text', 'sports-blood-tests', null, 'Results in 2 working days', '5 working days', false, 2, 48),
  ('not stated', 'sports-blood-tests', null, 'Results in 2 working days', null, true, null, null),
  ('no time', 'sports-blood-tests', null, 'Results sent to the EDGE app', null, false, null, null),
  ('more words', 'sports-blood-tests', null, 'Results in 2 working days](https://example.com', null, false, 2, 48),
  ('nothing', 'sports-blood-tests', null, null, null, null, null, null),
  -- Another provider with the same address and text is not EDGE's row.
  ('other provider', 'randox',
   'https://www.sportsbloodtests.co.uk/blood-tests/hormones/advanced-testosterone/',
   'Results in 3 working days', null, false, 3, 72);
SQL
for pass in 1 2; do
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f supabase/migrations/20261229160300_edge_result_times_shown.sql
done
psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 <<'SQL'
do $$
declare got text; want text;
begin
  select string_agg(
      test_name || '=' || coalesce(turnaround_days_text, '-') || '|' || coalesce(turnaround_raw, '-')
        || '|' || coalesce(turnaround_days::text, '-') || '|' || coalesce(turnaround_hours::text, '-'),
      E'\n' order by test_name collate "C")
    into got from public.provider_tests;
  want := concat_ws(E'\n',
    'in=Results in 3 working days|Results in 3 working days|3|72',
    'more words=-|Results in 2 working days](https://example.com|2|48',
    'no time=-|Results sent to the EDGE app|-|-',
    'not stated=-|Results in 2 working days|-|-',
    'nothing=-|-|-|-',
    'other provider=-|Results in 3 working days|3|72',
    'own text=5 working days|Results in 2 working days|2|48',
    'red-s=Results within 3-5 working days|Results within 3-5 working days|5|120',
    'red-s, newer=4 working days|Results in 4 working days|4|96',
    'testosterone=Results within 2 working days|Results within 2 working days|2|48',
    'testosterone, newer=Results in 1 working day|Results in 1 working day|1|24',
    'within=Results within 2 working days|Results within 2 working days|2|48');
  if got is distinct from want then
    raise exception E'FAIL\n--- got\n%\n--- want\n%', got, want;
  end if;
  raise notice 'ok: the two EDGE rows take the time their page states, the phrase is copied as written, and nothing else changes';
end $$;
SQL
echo "ALL PASSED"
