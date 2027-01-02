#!/usr/bin/env bash
# Replays the affiliate and AI OS migrations (twice, to prove they re-run
# cleanly) on a throwaway database, then runs the AI OS SQL assertions.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-ai-os.sh
# The script creates and drops a database named ai_os_test (override with
# AI_OS_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${AI_OS_TEST_DB:-ai_os_test}"
HERE=scripts/sql-tests

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}

# The stand-ins, then the migrations that shape the growth tables. Those with
# a repeat are run twice, to prove they re-run cleanly.
run "${HERE}/supabase-stubs.sql"
run supabase/migrations/20261001120000_affiliate_click_tracking.sql
run supabase/migrations/20261009160000_ai_os_dashboard.sql
run supabase/migrations/20261009160000_ai_os_dashboard.sql
run supabase/migrations/20261011150000_os_conversions_keep_click_on_move.sql
run supabase/migrations/20261011150000_os_conversions_keep_click_on_move.sql
run "${HERE}/ai-os-growth-stubs.sql"
run supabase/migrations/20261212061707_rate_limit_hit_shared_counter.sql
# Each file by its name. A pattern on the version alone ("2026123117*") once
# took in another author's migration written in the same hour.
for name in affiliate_click_limits os_plugin_sync_claims growth_changes_in_change_log \
  affiliate_performance_rate affiliate_click_offsite_label \
  live_metrics_counts_qualified_clicks import_keeps_amounts_left_out; do
  migration="$(ls supabase/migrations/*_"${name}".sql)"
  run "${migration}"
  run "${migration}"
done

# ai-os-growth runs first: the other file leaves rows behind that it would count.
for name in ai-os-growth ai-os-dashboard; do
  out="$(psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/${name}.test.sql" 2>&1)" || {
    echo "${out}" | grep -E "FAIL|ERROR" || echo "${out}"
    exit 1
  }
  passed="$(echo "${out}" | grep -c "NOTICE:  ok" || true)"
  if ! echo "${out}" | grep -q "ALL TESTS PASSED"; then
    echo "${name}: the file did not reach its end."
    exit 1
  fi
  echo "${name}: ${passed} assertions passed."
done
echo "ALL PASSED"
