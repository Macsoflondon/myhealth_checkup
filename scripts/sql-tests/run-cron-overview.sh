#!/usr/bin/env bash
# Loads the Scheduled jobs overview as it was (20261214032325) and as it is
# now (20261230160000, run twice to prove it re-runs cleanly) on a throwaway
# database with stubbed pg_cron tables, then runs the scenario checks in
# cron-overview.test.sql. The two definitions must return the same rows.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-cron-overview.sh
# The script creates and drops a database named cron_overview_test (override
# with CRON_OVERVIEW_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${CRON_OVERVIEW_TEST_DB:-cron_overview_test}"
HERE=scripts/sql-tests

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

sql() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 "$@" >/dev/null
}

sql -f "${HERE}/supabase-stubs.sql"
# The columns of pg_cron's tables that the overview reads.
sql <<'SQL'
alter table cron.job add column active boolean not null default true;
create table cron.job_run_details (
  runid bigserial primary key, jobid bigint, status text,
  start_time timestamptz, end_time timestamptz, return_message text
);
SQL

OLD=supabase/migrations/20261214032325_crux_control_fixes_20261214.sql
# The definition being replaced, under another name, then its grants.
awk '/^create or replace function public.admin_cron_overview\(\)/,/^\$\$;/' "${OLD}" \
  | sed 's/public\.admin_cron_overview()/public.admin_cron_overview_old()/' \
  | sql
awk '/^create or replace function public.admin_cron_overview\(\)/,/^\$\$;/' "${OLD}" | sql
grep -E "^(revoke|grant) .*public\.admin_cron_overview\(\)" "${OLD}" | sql

for pass in 1 2; do
  sql -f supabase/migrations/20261230160000_cron_overview_reads_recent_runs.sql
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/cron-overview.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
