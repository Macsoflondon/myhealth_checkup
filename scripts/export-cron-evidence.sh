#!/usr/bin/env bash
# Export the history of every scheduled job for the Cyber Essentials evidence pack.
#
# Usage:
#   SOURCE_DB_URL=... bash scripts/export-cron-evidence.sh [days]
#
# Default window: 90 days. Output in evidence/cron/YYYY-QX/ (or under
# EVIDENCE_ROOT when that is set):
#   cron-runs-*.csv          every run pg_cron started, for every job
#   cron-housekeeping-*.csv  the clean-up jobs' own log, with rows removed
#   cron-summary-*.json      one entry for each job, and what its last run did
#
# pg_cron says "succeeded" once a job's statement was sent. What the job then
# did is `last_outcome_ok` in the summary, read from
# private.scheduled_job_outcomes(), as the health check does.
#
# A weekly job deletes pg_cron's runs after 30 days, so a longer window holds
# only the runs that are left. `oldest_run_kept` in the summary says from when.
# Until 30/12/2026 this read public.cron_run_log alone: 6 jobs out of 49.
# Tested by scripts/sql-tests/run-cron-evidence.sh.
set -euo pipefail
: "${SOURCE_DB_URL:?set SOURCE_DB_URL}"

DAYS="${1:-90}"
if ! [[ "$DAYS" =~ ^[1-9][0-9]{0,3}$ ]]; then
  echo "The number of days must be a whole number from 1 to 9999." >&2
  exit 1
fi
QUARTER="$(python3 -c 'import datetime as d;n=d.datetime.now(d.timezone.utc);print(f"{n.year}-Q{((n.month-1)//3)+1}")')"
OUT_DIR="${EVIDENCE_ROOT:-evidence/cron}/${QUARTER}"
mkdir -p "$OUT_DIR"
TS=$(date -u +%Y%m%dT%H%M%SZ)
CSV="${OUT_DIR}/cron-runs-${DAYS}d-${TS}.csv"
HOUSEKEEPING="${OUT_DIR}/cron-housekeeping-${DAYS}d-${TS}.csv"
SUMMARY="${OUT_DIR}/cron-summary-${DAYS}d-${TS}.json"
db() { psql "$SOURCE_DB_URL" -v ON_ERROR_STOP=1 "$@"; }

echo "→ Exporting the last ${DAYS} days of scheduled job runs..."
# The job's command is left out on purpose. A run whose job has since been
# removed keeps its row.
db -c "\COPY (
  SELECT d.runid, d.jobid, coalesce(j.jobname, 'removed job ' || d.jobid) AS job_name,
         j.schedule, d.start_time, d.end_time,
         round(extract(epoch FROM d.end_time - d.start_time) * 1000) AS duration_ms,
         d.status, CASE WHEN d.status = 'failed' THEN left(d.return_message, 300) END AS error_message
  FROM cron.job_run_details d
  LEFT JOIN cron.job j ON j.jobid = d.jobid
  WHERE d.start_time >= now() - (interval '1 day' * ${DAYS})
  ORDER BY d.start_time DESC
) TO STDOUT WITH CSV HEADER" > "$CSV"

db -c "\COPY (
  SELECT id, job_name, started_at, finished_at, duration_ms, status, rows_affected, error_message
  FROM public.cron_run_log
  WHERE started_at >= now() - (interval '1 day' * ${DAYS})
  ORDER BY started_at DESC
) TO STDOUT WITH CSV HEADER" > "$HOUSEKEEPING"

db -At <<SQL > "$SUMMARY"
WITH runs AS (
  SELECT * FROM cron.job_run_details
  WHERE start_time >= now() - (interval '1 day' * ${DAYS})
), per_job AS (
  SELECT j.jobname AS job_name, j.schedule,
         count(r.runid) AS runs_started,
         count(*) FILTER (WHERE r.status = 'succeeded') AS statements_succeeded,
         count(*) FILTER (WHERE r.status = 'failed') AS statements_failed,
         round(avg(extract(epoch FROM r.end_time - r.start_time) * 1000)) AS avg_ms,
         max(r.start_time) AS last_run
  FROM cron.job j LEFT JOIN runs r ON r.jobid = j.jobid
  WHERE j.active
  GROUP BY j.jobid, j.jobname, j.schedule
)
SELECT json_build_object(
  'window_days', ${DAYS},
  'exported_at_utc', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'oldest_run_kept', (SELECT min(start_time) FROM cron.job_run_details),
  'active_jobs', (SELECT count(*) FROM per_job),
  'jobs_with_no_run', (SELECT coalesce(json_agg(job_name ORDER BY job_name), '[]') FROM per_job WHERE runs_started = 0),
  'per_job', (
    SELECT json_agg(to_json(x) ORDER BY x.job_name) FROM (
      SELECT p.*, o.ok AS last_outcome_ok, o.detail AS last_outcome_problem
      FROM per_job p LEFT JOIN private.scheduled_job_outcomes() o ON o.jobname = p.job_name
    ) x
  ),
  'recent_failures', (
    SELECT coalesce(json_agg(f), '[]') FROM (
      SELECT coalesce(j.jobname, 'removed job ' || r.jobid) AS job_name, r.start_time,
             left(r.return_message, 300) AS error_message
      FROM runs r LEFT JOIN cron.job j ON j.jobid = r.jobid
      WHERE r.status = 'failed'
      ORDER BY r.start_time DESC
      LIMIT 20
    ) f
  )
);
SQL

# An empty list of jobs is a failed export, not evidence.
python3 - "$SUMMARY" <<'PY'
import json, sys
summary = json.load(open(sys.argv[1]))
if not summary["active_jobs"]:
    sys.exit("No active scheduled job was found, so this is not evidence.")
print(json.dumps(summary, indent=2))
PY
echo "✓ ${CSV}"
echo "✓ ${HOUSEKEEPING}"
echo "✓ ${SUMMARY}"
