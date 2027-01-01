#!/usr/bin/env bash
# Crux Control security: the automations key, the counts soc-cluster compares,
# the limiter that counts rows, the refused call log, the heat map's figures
# and the changes an admin makes to an incident.
#
# Replays the security migrations of 31/12/2026 (twice, to prove they
# re-run cleanly) on a throwaway database that holds what production held on
# 31/12/2026, then runs the scenario checks in cc-security.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-cc-security.sh
# The script creates and drops a database named cc_security_test
# (override with CC_SECURITY_TEST_DB). Never point it at a real project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${CC_SECURITY_TEST_DB:-cc_security_test}"
HERE=scripts/sql-tests
MIGRATIONS=supabase/migrations

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}

run "${HERE}/cc-security-stubs.sql"
# Each file by its name, in the order they run. A pattern on the version alone
# would take in any other migration written in the same hour.
for pass in 1 2; do
  for name in automations_key_goes_to_this_project_only soc_signal_counts rate_limit_counts_rows \
    refused_call_log_keeps_no_address incident_counts_for_the_heat_map \
    incident_changes_keep_their_history; do
    run "$(ls "${MIGRATIONS}"/*_"${name}".sql)"
  done
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/cc-security.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
