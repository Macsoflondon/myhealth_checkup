#!/usr/bin/env bash
# Checks the sync-data migrations on a throwaway database:
#   20261231190000_clinician_review_only_when_stated.sql
#   20261231190100_test_names_follow_the_provider.sql
#   20261231190200_changed_biomarker_lists_are_logged.sql
# For the first it sets up tests whose clinician review column was written each way it ever
# was, runs the migration twice, runs the scenarios in sync-data.test.sql, and
# then proves the correction stops, changing nothing, when it would touch
# another column or write a log row.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-sync-data.sh
# The script creates and drops a database named sync_data_test (override with
# SYNC_DATA_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${SYNC_DATA_TEST_DB:-sync_data_test}"
HERE=scripts/sql-tests
MIG=supabase/migrations
REVIEW="${MIG}/20261231190000_clinician_review_only_when_stated.sql"
NAMES="${MIG}/20261231190100_test_names_follow_the_provider.sql"
MARKERS="${MIG}/20261231190200_changed_biomarker_lists_are_logged.sql"

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
OUT="$(mktemp)"
trap 'rm -f "${OUT}"; psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

sql() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 "$@" >/dev/null
}
checks() {
  PGOPTIONS="-c client_min_messages=notice" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" 2>&1 | grep -E "ok:|FAIL|ERROR|ALL PASSED"
}

sql -f "${HERE}/sync-data-stubs.sql"

# One test for each way the column was ever written. The name says how, and
# after " -> " what the test must hold once the migration has run.
sql <<'SQL'
create function public.add_test(p_provider text, p_name text, p_review boolean, p_listed boolean,
  p_log_type text default null, p_log_by text default null) returns void language plpgsql as $$
declare
  v_id uuid;
begin
  insert into public.provider_tests (provider_id, test_name, is_active, price, gp_review_included,
    updated_at, scraped_at, last_validated_at)
  values (p_provider, p_name, p_listed, 49, p_review,
    '2026-12-30 18:00+00', '2026-12-30 18:00+00', '2026-12-30 18:00+00')
  returning id into v_id;
  if p_log_type is not null then
    insert into public.product_change_log (provider_test_id, provider_id, change_type, changed_by)
    values (v_id::text, p_provider, p_log_type, p_log_by);
  end if;
end $$;
select public.add_test('clinilabs', 'the column default, listed -> null', true, true);
select public.add_test('randox', 'the column default, not listed -> null', true, false);
select public.add_test('medichecks', 'typed true by the Medichecks sync -> null', true, true);
select public.add_test('medichecks', 'a new Medichecks test, typed true -> null', true, true, 'listed_auto', 'mhc-medichecks-sync');
select public.add_test('lola-health', 'a new Lola test, which took the default -> null', true, true, 'listed_auto', 'mhc-shopify-sync');
select public.add_test('goodbody-clinic', 'brought back by a sync, never read for a review -> null', true, true, 'relisted_auto', 'mhc-shopify-rich-sync');
select public.add_test('goodbody-clinic', 'hidden by a sync -> null', true, false, 'delisted_auto', 'mhc-shopify-rich-sync');
select public.add_test('goodbody-clinic', 'a new test whose page states a review -> true', true, true, 'listed_auto', 'mhc-shopify-rich-sync');
select public.add_test('clinilabs', 'a new Clinilabs test whose page states a review -> true', true, true, 'listed_auto', 'mhc-shopify-sync');
select public.add_test('london-medical-laboratory', 'a new test read from its page -> true', true, true, 'listed_auto', 'mhc-lml-scrape');
select public.add_test('london-health-company', 'a new test whose page states nothing -> null', null, true, 'listed_auto', 'mhc-shopify-rich-sync');
select public.add_test('goodbody-clinic', 'a false nobody can account for -> false', false, true);
select public.add_test('sports-blood-tests', 'an empty value -> null', null, true);
create table public.tests_before as select * from public.provider_tests;
create table public.logs_before as select count(*) as n from public.product_change_log;
SQL

# Twice, each time in one transaction, as production runs it.
for round in 1 2; do
  sql --single-transaction -f "${REVIEW}"
done
echo "ok: the migration runs twice"
checks "${HERE}/sync-data.test.sql"

# The correction stops when it would change anything but its own column. A
# statement trigger, which it does not switch off, stands in for such a fault.
sql <<'SQL'
-- One test claims a review again, set quietly so the scenarios' baseline holds.
alter table public.provider_tests disable trigger user;
update public.provider_tests set gp_review_included = true where test_name like 'the column default, listed%';
alter table public.provider_tests enable trigger user;
create table public.guard_before as select * from public.provider_tests;
create function public.touch_a_price() returns trigger language plpgsql as $$
begin
  if pg_trigger_depth() = 1 then
    update public.provider_tests set price = price + 1 where test_name like 'an empty value%';
  end if;
  return null;
end $$;
create trigger noisy_statement after update on public.provider_tests
  for each statement execute function public.touch_a_price();
SQL
if sql --single-transaction -f "${REVIEW}" 2>"${OUT}"; then
  echo "FAIL: the correction changed another column and did not stop"; exit 1
fi
grep -q "another column of provider_tests changed. Nothing was changed." "${OUT}" \
  || { echo "FAIL: the correction stopped for another reason"; cat "${OUT}"; exit 1; }
sql <<'SQL'
drop trigger noisy_statement on public.provider_tests;
create function public.write_a_log() returns trigger language plpgsql as $$
begin
  insert into public.provider_test_history (provider_id, test_name) values ('x', 'noise');
  return null;
end $$;
create trigger noisy_statement after update on public.provider_tests
  for each statement execute function public.write_a_log();
SQL
if sql --single-transaction -f "${REVIEW}" 2>"${OUT}"; then
  echo "FAIL: the correction wrote a history row and did not stop"; exit 1
fi
grep -q "a log or history row was written. Nothing was changed." "${OUT}" \
  || { echo "FAIL: the correction stopped for another reason"; cat "${OUT}"; exit 1; }
sql <<'SQL'
drop trigger noisy_statement on public.provider_tests;
do $$
begin
  if exists (
    select 1 from public.provider_tests t join public.guard_before b using (id)
    where to_jsonb(t) is distinct from to_jsonb(b)
  ) or exists (select 1 from public.provider_test_history)
    or exists (
      select 1 from pg_trigger
      where tgrelid = 'public.provider_tests'::regclass and not tgisinternal and tgenabled <> 'O')
  then
    raise exception 'FAIL: a refused correction left something changed';
  end if;
end $$;
SQL
echo "ok: a correction that would change another column, or write a log row, is refused and leaves nothing changed"
sql --single-transaction -f "${REVIEW}"
checks "${HERE}/sync-data.test.sql" >/dev/null
echo "ok: run again without the fault, the same correction clears the claim and every scenario holds"

# The records a changed test leaves, on the same tests. The stand-in for noisy
# triggers goes first: from here on every log row must be one of ours.
sql -c "drop trigger provider_tests_log_category_change on public.provider_tests" \
  -c "truncate public.product_change_log"
sql <<'SQL'
insert into public.provider_tests (provider_id, test_name, url, biomarker_count, biomarkers_list) values
  ('goodbody-clinic', 'Guardant Reveal', 'https://goodbodyclinic.com/products/guardant-reveal-cancer-test', 3, null),
  ('goodbody-clinic', 'Guardant360 CDx', 'https://goodbodyclinic.com/products/guardant360-cdx', 74, null),
  ('randox', 'Another test of three', 'https://randoxhealth.com/products/guardant-reveal-cancer-test', 3, null);
SQL
for round in 1 2; do
  sql --single-transaction -f "${NAMES}"
  sql --single-transaction -f "${MARKERS}"
done
echo "ok: the later migrations run twice"
checks "${HERE}/sync-data-changes.test.sql"
echo "SYNC DATA SUITE: ALL PASSED"
