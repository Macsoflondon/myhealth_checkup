#!/usr/bin/env bash
# Checks migration 20270102131122, which moves the ratings check into the 6 hour price sync cycle, and its rollback,
# against the real health check function and every job schedule the migrations set.
# Needs a disposable PostgreSQL server; never point it at a real project.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-ratings-schedule.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${RATINGS_SCHEDULE_TEST_DB:-ratings_schedule_test}"
HERE=scripts/sql-tests
MIGRATIONS=supabase/migrations
MIGRATION=supabase/migrations/20270102131122_provider_ratings_every_6_hours.sql
ROLLBACK="$(mktemp)"
psql -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'rm -f "${ROLLBACK}"; psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT
# The rollback exactly as written in the migration's comments.
sed -n '/^-- begin;$/,$p' "${MIGRATION}" | sed 's/^-- \{0,1\}//' > "${ROLLBACK}"

sql() {
  PGOPTIONS="-c client_min_messages=warning" psql -d "${DB}" -q -v ON_ERROR_STOP=1 "$@" >/dev/null
}
sql -f "${HERE}/system-health-stubs.sql"
sed -n "/create or replace function public.mhc_price_sync_jobs/I,/^\\\$\\\$;/p" \
  "${MIGRATIONS}/20261228103300_price_sync_one_feed_page_list.sql" | sql
for file in 20261016190000_system_health_alerts 20261229150000_alert_deliveries 20261229150100_scheduled_job_outcomes; do
  sql -f "${MIGRATIONS}/${file}.sql"
done
# Each job's newest schedule in the migrations, in the order they were applied. Jobs switched off
# by a loop stay in, so the clash check covers at least every job that runs.
perl -0777 -ne '
  s/^\s*--.*$//mg;
  while (/cron\.(?:schedule\s*\(\s*\x27([^\x27]+)\x27\s*,\s*\x27([^\x27]+)\x27|unschedule\s*\(\s*\x27([^\x27]+)\x27)/gi) {
    defined $3 ? delete $job{$3} : ($job{$1} = $2);
  }
  END {
    print "delete from cron.job where true;\n";
    print "insert into cron.job (jobname, schedule, command) values (\x27$_\x27, \x27$job{$_}\x27, \x27select 1\x27);\n" for sort keys %job;
  }' $(ls "${MIGRATIONS}"/*.sql | grep -vF "${MIGRATION}") | sql

PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 -v rollback="${ROLLBACK}" -f "${HERE}/ratings-schedule.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
