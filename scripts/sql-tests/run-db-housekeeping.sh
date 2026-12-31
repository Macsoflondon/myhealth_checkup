#!/usr/bin/env bash
# Retention rules, clean-up jobs, housekeeping indexes, the list of providers
# the catalogue takes, and the audit row of a deleted profile.
#
# Replays migrations 20261231120000 to 20261231120400 (twice, to prove they
# re-run cleanly) on a throwaway database, then runs db-housekeeping.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-db-housekeeping.sh
# Creates and drops db_housekeeping_test (override with DB_HOUSEKEEPING_TEST_DB).
# Never point it at a real project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${DB_HOUSEKEEPING_TEST_DB:-db_housekeeping_test}"
HERE=scripts/sql-tests

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}

run "${HERE}/supabase-stubs.sql"
run "${HERE}/db-housekeeping-stubs.sql"
# Each file by its name, in the order they run. A pattern on the version alone
# would take in any other migration written in the same hour.
for pass in 1 2; do
  for name in retention_one_rule_per_table hourly_and_weekly_cleanups housekeeping_indexes \
    catalogue_takes_listed_providers_only profile_deletes_name_the_record; do
    run "$(ls supabase/migrations/*_"${name}".sql)"
  done
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/db-housekeeping.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"

# Sign-ups nobody confirmed, on the same database with the same daily job.
sed -n '/^create table public.newsletter_subscribers/,/^);/p;/^insert into public.newsletter_subscribers/,/;$/p' \
  "${HERE}/email-forms-stubs.sql" | psql -d "${DB}" -q -v ON_ERROR_STOP=1 >/dev/null
for pass in 1 2; do
  run supabase/migrations/20261231131000_newsletter_double_opt_in.sql
  run supabase/migrations/20270101160200_unconfirmed_newsletter_sign_ups_are_deleted.sql
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/newsletter-retention.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"

# Admin recovery tokens, on the same database with the same daily job. The table is
# made by its own migration.
run supabase/migrations/20260730005239_c6e093f3-636c-467f-ad3f-c93d62b3bcec.sql
for pass in 1 2; do
  run supabase/migrations/20270101191000_recovery_tokens_retention.sql
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/recovery-tokens-retention.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
