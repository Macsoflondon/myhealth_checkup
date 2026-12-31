#!/usr/bin/env bash
# Replays the migrations behind the public and AI functions (twice, to prove
# they re-run cleanly) on a throwaway database with stubbed tables, then runs
# the scenario checks in edge-public.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-edge-public.sh
# The script creates and drops a database named edge_public_test (override
# with EDGE_PUBLIC_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${EDGE_PUBLIC_TEST_DB:-edge_public_test}"
HERE=scripts/sql-tests

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}

run "${HERE}/supabase-stubs.sql"
run "${HERE}/edge-public-stubs.sql"
for pass in 1 2; do
  run supabase/migrations/20270101160000_daily_limit_hit.sql
  run supabase/migrations/20270101190000_retire_live_comparison_panels.sql
done
# A preview copy with no pg_cron at all.
psql -d "${DB}" -q -v ON_ERROR_STOP=1 -c "alter schema cron rename to cron_away"
run supabase/migrations/20270101190000_retire_live_comparison_panels.sql
psql -d "${DB}" -q -v ON_ERROR_STOP=1 -c "alter schema cron_away rename to cron"

# Two callers at the same moment: twenty hits from ten connections, all counted.
for n in $(seq 1 10); do
  psql -d "${DB}" -qAtc "select public.daily_limit_hit('burst-daily', 'all', 15); select public.daily_limit_hit('burst-daily', 'all', 15);" >/dev/null &
done
wait

PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/edge-public.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
