#!/usr/bin/env bash
# Who may read and write security records: the change log, the function log,
# security scans, alert recipients, backup codes, the health data read log,
# scraper alerts, has_role, the two helpers that hold the service key, and views
# a visitor may select, and the sessions an admin recovery ends.
#
# Replays migrations 20270102130504 to 20270102130514 and 20270102130557 (twice,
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
# Each file by its name, in the order they run. A pattern on the version alone
# would take in any other migration written in the same hour.
for pass in 1 2; do
  for name in security_logs_append_only alert_recipient_changes_logged alert_recipient_allow_list \
    health_data_read_log_writes_again backup_code_hashes admin_acknowledge_alert \
    has_role_answers_for_the_caller run_logged_cleanup_owner_only \
    service_key_goes_to_this_project_only public_reads_never_ask_for_a_role leftover_grants \
    image_check_summary_is_for_admins recovery_ends_open_sessions; do
    run "$(ls "${MIGRATIONS}"/*_"${name}".sql)"
  done
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/security-records.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
