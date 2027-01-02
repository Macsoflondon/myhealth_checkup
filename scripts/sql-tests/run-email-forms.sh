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
  run "$(ls supabase/migrations/*_consumer_complaints.sql)"
  run "$(ls supabase/migrations/*_newsletter_double_opt_in.sql)"
  run "$(ls supabase/migrations/*_admin_erase_complaint.sql)"
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/email-forms.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"

# Requests for one address at the same moment, in two sessions. The second waits
# for the first, whose transaction stays open for a second.
one() { psql -d "${DB}" -qAtX -v ON_ERROR_STOP=1 -c "$1"; }
ask() { echo "select public.newsletter_request_confirmation('race@example.test', 'footer', repeat('$1', 64), now() + interval '7 days')"; }
press() { echo "select public.newsletter_confirm(repeat('$1', 64), null, null)"; }
at_once() {
  local out first
  out="$(mktemp)"
  one "begin; $1; select pg_sleep(1); commit;" >"${out}" &
  first=$!
  # Until the first session holds its lock on the row, or its new row is written.
  until [ "$(one "select count(*) from pg_stat_activity where datname = current_database() and wait_event = 'PgSleep'")" = 1 ]; do
    kill -0 "${first}" 2>/dev/null || break
  done
  second="$(one "$2")"
  wait "${first}"
  first_said="$(head -1 "${out}")"
  rm -f "${out}"
}
row="from public.newsletter_subscribers where email = 'race@example.test'"
at_once "$(ask a)" "$(ask b)"
held="$(one "select (confirm_links ? repeat('a', 64) and confirm_links ? repeat('b', 64))::text || confirm_requests_count ${row}")"
[ "${held}" = "true2" ] || { echo "FAIL: two sign-ups at once left '${held}'"; exit 1; }
echo "ok: two sign-ups at once keep both links"
at_once "$(press a)" "$(press b)"
[ "${first_said}${second}" = "tf" ] || { echo "FAIL: two links pressed at once said '${first_said}${second}'"; exit 1; }
echo "ok: two links pressed at once confirm once"
one "$(ask c)" >/dev/null
at_once "select public.newsletter_unsubscribe(unsubscribe_token) ${row}" "$(press c)"
left="$(one "select status ${row}")"
[ "${first_said}${second}${left}" = "tfunsubscribed" ] || { echo "FAIL: a link pressed while unsubscribing left '${left}'"; exit 1; }
echo "ok: a link pressed while the person unsubscribes subscribes nobody"
echo "ALL PASSED"
