#!/usr/bin/env bash
# Runs the migrations of the personal health record on a throwaway database, then
# phr-record.test.sql: consent, reading, two-factor, deletion and retention. The record's
# own tables, functions and policies come from the real files. Only the older tables beside
# them have stand-ins (phr-record-stubs.sql). run-preview-replay.sh runs the same test on the
# whole schema. This one needs no PostgreSQL 17, so it is the quick one to run.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-phr-record.sh
# The script creates and drops a database named phr_record_test (override with
# PHR_RECORD_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${PHR_RECORD_TEST_DB:-phr_record_test}"
HERE=scripts/sql-tests
MIG=supabase/migrations

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

sql() {
  PGOPTIONS="-c client_min_messages=warning" psql -d "${DB}" -q -v ON_ERROR_STOP=1 "$@"
}
run() { sql -f "$1" >/dev/null; }
# The lines of a migration from one pattern to another. It fails when it finds none.
part() {
  local text; text="$(sed -nE "/$2/,/$3/p" "$1")"
  [ -n "${text}" ] || { echo "FAIL: no \"$2\" in $1" >&2; return 1; }
  printf '%s\n' "${text}"
}

run "${HERE}/supabase-stubs.sql"
run "${HERE}/phr-record-stubs.sql"
# The consent and upload tables, as the file that made them has them.
OPS="$(ls ${MIG}/*_enterprise_operational_intelligence_platform.sql)"
for t in patient_uploads biomarker_history consent_records fhir_bundles; do
  part "${OPS}" "^CREATE TABLE IF NOT EXISTS public.clinical_${t} \(" "^\);" | sql >/dev/null
  sql -c "alter table public.clinical_${t} enable row level security"
done
part "${OPS}" '^CREATE POLICY "user_consent_records"' ';$' | sql >/dev/null
run "${MIG}/20260914232524_097b5fca-8ca0-4a7c-91d5-a44678e38dc8.sql"
run "${MIG}/20260914232613_ffae8908-459e-4f01-9203-304ae6fbc9ef.sql"
run "$(ls ${MIG}/*_stage1_personal_health_records_gate.sql)"
# Every file of the record, in order. A new one is picked up by its name.
found=0
for f in "${MIG}"/*_phr_*.sql; do
  run "${f}"
  found=$((found + 1))
done
[ "${found}" -ge 11 ] || { echo "FAIL: only ${found} files of the record"; exit 1; }
part "$(ls ${MIG}/*_mfa_read_gates_and_retention_lockdown.sql)" \
  '^CREATE OR REPLACE FUNCTION public.current_user_has_verified_mfa' '^\$\$;' | sql >/dev/null
part "$(ls ${MIG}/*_mfa_read_gates_remaining_tables.sql)" '^-- 2\. Member' '^END \$\$;' | sql >/dev/null

sql -c "insert into auth.users (id) values
  ('5ec0d000-0000-4000-8000-00000000000a'), ('5ec0d000-0000-4000-8000-00000000000b')"
# The test always ends in an error that holds its result, so nothing it did stays.
out="$(sql -f "${HERE}/phr-record.test.sql" 2>&1 || true)"
if ! grep -q "PHR_TEST_PASS" <<<"${out}" || grep -q " FAIL " <<<"${out}"; then
  echo "FAIL: the health record"; echo "${out}"; exit 1
fi
grep -oE " ok [a-z0-9_]+" <<<"${out}" | sed 's/^ ok /ok: /'
echo "PHR RECORD: ALL PASSED"
