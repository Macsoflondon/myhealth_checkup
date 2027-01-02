#!/usr/bin/env bash
# Yearly partitions that make themselves, the emergency freeze the price syncs
# read and the change log row each freeze leaves.
#
# Runs the three migrations twice, to prove they re-run cleanly, on a throwaway
# database with stubbed tables, then cc-operations.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-cc-operations.sh
# Creates and drops cc_operations_test (override with CC_OPERATIONS_TEST_DB).
# Never point it at a real project. admin_erase_complaint() is tested by
# run-email-forms.sh, beside the table it deletes from.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${CC_OPERATIONS_TEST_DB:-cc_operations_test}"
HERE=scripts/sql-tests

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}

run "${HERE}/supabase-stubs.sql"
run "${HERE}/cc-operations-stubs.sql"
for pass in 1 2; do
  run "$(ls supabase/migrations/*_yearly_partitions_make_themselves.sql)"
  run "$(ls supabase/migrations/*_price_syncs_read_the_freeze.sql)"
  run "$(ls supabase/migrations/*_price_sync_freeze_changes_logged.sql)"
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/cc-operations.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
