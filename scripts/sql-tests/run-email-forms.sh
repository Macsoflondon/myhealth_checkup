#!/usr/bin/env bash
# Replays the migrations behind the complaints form and the newsletter sign-up
# (twice, to prove they re-run cleanly) on a throwaway database with stubbed
# tables, then runs the scenario checks in email-forms.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-email-forms.sh
# The script creates and drops a database named email_forms_test (override
# with EMAIL_FORMS_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${EMAIL_FORMS_TEST_DB:-email_forms_test}"
HERE=scripts/sql-tests

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}

run "${HERE}/supabase-stubs.sql"
run "${HERE}/email-forms-stubs.sql"
for pass in 1 2; do
  run supabase/migrations/20261231130000_consumer_complaints.sql
  run supabase/migrations/20261231131000_newsletter_double_opt_in.sql
  run supabase/migrations/20270101140000_admin_erase_complaint.sql
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/email-forms.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"

# Two sign-ups naming one address at the same moment, in two sessions. The second
# waits for the first, so one link works and the other is the one it replaced.
one() { psql -d "${DB}" -qAtX -v ON_ERROR_STOP=1 -c "$1"; }
ask() { echo "select count(*) from public.newsletter_request_confirmation('race@example.test', 'footer', repeat('$1', 64), now() + interval '7 days')"; }
one "begin; $(ask a); select pg_sleep(1); commit;" >/dev/null &
first=$!
sleep 0.3
one "$(ask b)" >/dev/null
wait "${first}"
held="$(one "select left(confirm_token_hash, 1) || left(previous_confirm_token_hash, 1) || confirm_requests_count from public.newsletter_subscribers where email = 'race@example.test'")"
[ "${held}" = "ba2" ] || { echo "FAIL: two sign-ups at once left '${held}'"; exit 1; }
echo "ok: two sign-ups at once leave one working link and the one it replaced"
