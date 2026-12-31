#!/usr/bin/env bash
# Who may read and write security records: the change log, the function log,
# security scans, alert recipients, backup codes, the health data read log,
# scraper alerts, has_role, the two helpers that hold the service key, and views
# a visitor may select.
#
# Replays migrations 20261231110000 to 20261231111000 and 20270101180000 (twice,
# to prove they re-run cleanly) on a throwaway database that holds what production held on
# 30/12/2026, then runs the scenario checks in security-records.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-security-records.sh
# The script creates and drops a database named security_records_test
# (override with SECURITY_RECORDS_TEST_DB). Never point it at a real project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${SECURITY_RECORDS_TEST_DB:-security_records_test}"
HERE=scripts/sql-tests
MIGRATIONS=supabase/migrations

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}

run "${HERE}/security-records-stubs.sql"
for pass in 1 2; do
  for file in "${MIGRATIONS}"/2026123111*.sql "${MIGRATIONS}"/20270101180000_*.sql; do
    run "${file}"
  done
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/security-records.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
