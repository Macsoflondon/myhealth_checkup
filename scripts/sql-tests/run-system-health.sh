#!/usr/bin/env bash
# Replays the system health migrations on a throwaway database with stubbed
# pg_net, pg_cron and alert delivery, then runs the scenario checks in
# system-health.test.sql, scheduled-jobs.test.sql and health-rules.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-system-health.sh
# The script creates and drops a database named system_health_test (override
# with SYSTEM_HEALTH_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${SYSTEM_HEALTH_TEST_DB:-system_health_test}"
HERE=scripts/sql-tests
MIGRATIONS=supabase/migrations

fresh_database() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
}
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}
# One function out of an applied migration, from its CREATE to its closing $$.
run_function() {
  sed -n "/create or replace function $2/I,/^\\\$\\\$;/p" "$1" \
    | PGOPTIONS="-c client_min_messages=warning" psql -d "${DB}" -q -v ON_ERROR_STOP=1 >/dev/null
}

prepare() {
  fresh_database
  run "${HERE}/system-health-stubs.sql"
  run_function "${MIGRATIONS}/20261228103300_price_sync_one_feed_page_list.sql" "public.mhc_price_sync_jobs"
  run_function "${MIGRATIONS}/20260515093548_001f979c-e5b1-4ec8-acc8-a97f032275df.sql" "public.detect_protected_call_abuse"
  run "${MIGRATIONS}/20261016190000_system_health_alerts.sql"
  # The later migrations patch the function in place, in this order. Each one
  # stops if the text it replaces is missing, so they run once.
  run "${MIGRATIONS}/20261214034310_alert_failed_cron_runs_20261214.sql"
  run "${MIGRATIONS}/20261214034635_system_health_check_single_pass_cron_lookup.sql"
  run "${MIGRATIONS}/20261216023436_system_health_check_cron_window_by_runid.sql"
  run "${MIGRATIONS}/20261223090000_system_health_listing_pages.sql"
  # Twice, to prove they re-run cleanly.
  for _ in 1 2; do
    run "${MIGRATIONS}/20261229150000_alert_deliveries.sql"
    run "${MIGRATIONS}/20261229150100_scheduled_job_outcomes.sql"
    run "${MIGRATIONS}/20261229150200_system_health_check_reads_outcomes.sql"
  done
  run_function "$(ls "${MIGRATIONS}"/*_price_sync_queue_and_status.sql)" "private.answer_in_words"
  run_function "$(ls "${MIGRATIONS}"/*_price_sync_queue_and_status.sql)" "private.sync_problem"
  run "$(ls "${MIGRATIONS}"/*_price_syncs_read_the_freeze.sql)"
  for _ in 1 2; do
    run "$(ls "${MIGRATIONS}"/*_health_check_reads_refusals_and_partial_fetches.sql)"
    run "$(ls "${MIGRATIONS}"/*_health_check_every_requested_rule.sql)"
  done
}

for suite in system-health scheduled-jobs health-rules; do
  prepare
  echo "== ${suite}"
  PGOPTIONS="-c client_min_messages=notice" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/${suite}.test.sql" 2>&1 \
    | grep -E "ok:|FAIL|ERROR|ALL PASSED"
done
