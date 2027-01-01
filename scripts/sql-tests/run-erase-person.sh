#!/usr/bin/env bash
# Runs the migration behind "Erase a person's data" (twice, to prove it re-runs
# cleanly) on a throwaway database with stubbed tables, then the scenarios in
# erase-person.test.sql: one check for every table it reaches.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on:
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-erase-person.sh
# Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${ERASE_PERSON_TEST_DB:-erase_person_test}"
HERE=scripts/sql-tests

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}

run "${HERE}/supabase-stubs.sql"
run "${HERE}/erase-person-stubs.sql"
run "$(ls supabase/migrations/*_admin_erase_person.sql)"
run "$(ls supabase/migrations/*_admin_erase_person.sql)"
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/erase-person.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
