#!/usr/bin/env bash
# Checks 20270101194000_new_test_columns_stay_readable.sql on a throwaway
# database, in both orders it can meet the owner's draft of column grants.
# Needs a disposable PostgreSQL server; never point it at a real project.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-new-columns-readable.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${NEW_COLUMNS_READABLE_TEST_DB:-new_columns_readable_test}"
psql -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT
psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 \
  -v migration=supabase/migrations/20270101194000_new_test_columns_stay_readable.sql \
  -f scripts/sql-tests/new-columns-readable.test.sql 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
