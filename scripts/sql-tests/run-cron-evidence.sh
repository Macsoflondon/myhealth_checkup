#!/usr/bin/env bash
# Runs scripts/export-cron-evidence.sh against a throwaway database that holds
# pg_cron's tables as production has them.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on:
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-cron-evidence.sh
# Creates and drops cron_evidence_test. Never point it at a real project.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=cron_evidence_test
WORK="$(mktemp -d)"
drop() { psql -d postgres -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true; }
trap 'drop; rm -rf "$WORK"' EXIT
drop
psql -d postgres -qc "create database ${DB}"

psql -d "$DB" -q -v ON_ERROR_STOP=1 <<'SQL'
create schema cron;
create schema private;
create table cron.job (jobid bigint primary key, jobname text, schedule text, command text, active boolean not null default true);
create table cron.job_run_details (runid bigserial primary key, jobid bigint, command text, status text, return_message text, start_time timestamptz, end_time timestamptz);
create table public.cron_run_log (id bigserial primary key, job_name text, started_at timestamptz, finished_at timestamptz, duration_ms int, status text, rows_affected int, error_message text);
create function private.scheduled_job_outcomes()
returns table (jobname text, last_run_at timestamptz, ok boolean, counts boolean, failed_runs integer, detail text)
language sql stable as $$ values ('mhc-lola'::text, now(), false, true, 2, 'The price sync read no page.'::text) $$;
insert into cron.job values
  (1, 'mhc-lola', '8 */6 * * *', 'select secret_word', true),
  (2, 'cleanup-rate-limits-hourly', '5 * * * *', 'x', true),
  (3, 'never-started', '0 3 * * 0', 'x', true),
  (4, 'switched-off', '0 3 * * 0', 'x', false);
insert into cron.job_run_details (jobid, command, status, return_message, start_time, end_time) values
  (1, 'select secret_word', 'succeeded', '1 row', now() - interval '1 day', now() - interval '1 day' + interval '2 seconds'),
  (1, 'select secret_word', 'failed', 'ERROR: no such table', now() - interval '2 days', now() - interval '2 days'),
  (2, 'x', 'succeeded', null, now() - interval '1 hour', now() - interval '1 hour'),
  (99, 'x', 'succeeded', null, now() - interval '3 days', null),
  (2, 'x', 'succeeded', null, now() - interval '100 days', now() - interval '100 days');
insert into public.cron_run_log (job_name, started_at, status) values ('cleanup_old_rate_limits', now() - interval '1 hour', 'success');
SQL

export SOURCE_DB_URL="dbname=${DB}" EVIDENCE_ROOT="$WORK/evidence"
bash scripts/export-cron-evidence.sh 90 >/dev/null

python3 - "$EVIDENCE_ROOT" <<'PY'
import csv, glob, json, sys
root = sys.argv[1]
one = lambda name: glob.glob(f"{root}/*/{name}")[0]
runs = list(csv.DictReader(open(one("cron-runs-90d-*.csv"))))
summary = json.load(open(one("cron-summary-90d-*.json")))
jobs = {j["job_name"]: j for j in summary["per_job"]}
def ok(name, held):
    if not held:
        sys.exit(f"FAIL: {name}")
    print(f"ok: {name}")
ok("every active job is in the summary, and no other", set(jobs) == {"mhc-lola", "cleanup-rate-limits-hourly", "never-started"})
ok("a job that never ran is named", summary["jobs_with_no_run"] == ["never-started"] and jobs["never-started"]["runs_started"] == 0)
ok("runs are counted inside the window", len(runs) == 4 and jobs["mhc-lola"]["runs_started"] == 2 and jobs["cleanup-rate-limits-hourly"]["runs_started"] == 1)
ok("a run of a removed job is kept", any(r["job_name"] == "removed job 99" for r in runs))
ok("the summary says what the last run really did", jobs["mhc-lola"]["last_outcome_ok"] is False and jobs["mhc-lola"]["last_outcome_problem"])
ok("failures are listed", [f["job_name"] for f in summary["recent_failures"]] == ["mhc-lola"])
ok("no job command leaves the database", "secret_word" not in open(one("cron-runs-90d-*.csv")).read() + json.dumps(summary))
ok("the summary says how far back the runs go", bool(summary["oldest_run_kept"]))
PY

for days in 0 -1 "1); drop table cron.job; --" abc; do
  if bash scripts/export-cron-evidence.sh "$days" >/dev/null 2>&1; then
    echo "FAIL: accepted a window of '${days}' days"; exit 1
  fi
done
echo "ok: only a whole number of days is accepted"
psql -d "$DB" -qc "delete from cron.job"
if bash scripts/export-cron-evidence.sh 30 >/dev/null 2>&1; then
  echo "FAIL: exported evidence with no job in it"; exit 1
fi
echo "ok: a database with no job is refused"
echo "ALL PASSED"
