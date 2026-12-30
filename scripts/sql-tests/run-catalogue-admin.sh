#!/usr/bin/env bash
# Replays the catalogue admin migrations of 31/12/2026 (twice, to prove they
# re-run cleanly) on a throwaway database with stubbed tables, then runs the
# scenario checks in catalogue-admin.test.sql: using a provider's biomarker
# list, one promotion run at a time, and moving a test to another master test.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-catalogue-admin.sh
# The script creates and drops a database named catalogue_admin_test (override
# with CATALOGUE_ADMIN_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${CATALOGUE_ADMIN_TEST_DB:-catalogue_admin_test}"
HERE=scripts/sql-tests

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}

run "${HERE}/supabase-stubs.sql"
run "${HERE}/catalogue-admin-stubs.sql"
for pass in 1 2; do
  run supabase/migrations/20261231180100_apply_provider_biomarker_list.sql
  run supabase/migrations/20261231180200_promotion_runs_one_at_a_time.sql
  run supabase/migrations/20261231180300_test_mapper_groups_single_listings.sql
  run supabase/migrations/20261231180400_drop_unused_catalogue_indexes.sql
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/catalogue-admin.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"

# Two runs start in the same moment: only one gets an id.
psql -d "${DB}" -q -c "delete from public.scrape_run_log" >/dev/null
psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 \
  -c "begin; select public.begin_promotion_run(); select pg_sleep(1.5); commit;" >/dev/null &
first=$!
sleep 0.5
second=$(psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 -c "select coalesce(public.begin_promotion_run()::text, 'refused')")
wait "${first}"
if [ "${second}" != "refused" ]; then
  echo "FAIL: two promotion runs started in the same moment"
  exit 1
fi
echo "ok: two promotion runs in the same moment: one works, the other stands back"
