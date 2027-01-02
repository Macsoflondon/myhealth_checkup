#!/usr/bin/env bash
# Rebuilds the database from every file in supabase/migrations, as a Supabase preview
# copy does, on its own throwaway PostgreSQL 17, and checks migration 20261228101344 and
# the replay adaptations in 20261216030325, 20261014120000 and 20261214043659. It starts
# and removes its own server, which has no network listener, never runs pg_cron jobs and
# has a stand-in for pg_net that queues requests without sending them. It also runs the
# health check on the finished schema. Needs `patch`, and either nix or PostgreSQL 17 from
# apt.postgresql.org: PREVIEW_REPLAY_APT=/ says where apt put it, as the GitHub job does.
#   bash scripts/sql-tests/run-preview-replay.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
HERE=scripts/sql-tests
MIG=supabase/migrations
FIX="20261228101344_mhc_prefetch_shopify_feeds_requires_sync_secret.sql"
LIST="20261228103300_price_sync_one_feed_page_list.sql"
STOP=20261216030325
FEEDS=20261014120000

TMP="$(mktemp -d /tmp/preview-replay.XXXX)"; chmod 755 "${TMP}"
trap 'rm -rf "${TMP}"' EXIT
if [ -n "${PREVIEW_REPLAY_APT:-}" ]; then
  BIN="$(bash "${HERE}/preview-replay-server.sh" "${TMP}/server" "${PREVIEW_REPLAY_APT}")"
else
  BIN="$(nix build --impure --no-link --print-out-paths --file "${HERE}/preview-replay.nix" | tail -1)/bin"
fi
export PATH="${BIN}:${PATH}"
AS=(); if [ "$(id -u)" = 0 ]; then AS=(setpriv --reuid=65534 --clear-groups); fi
unset PGDATABASE PGPASSWORD PGSERVICE PGOPTIONS
export PGHOST="${TMP}/pg" PGPORT=5597 PGUSER=postgres PGSSLMODE=disable PGDATABASE=postgres
stop() { "${AS[@]}" pg_ctl -D "${TMP}/pg/d" stop -m immediate >/dev/null 2>&1 || true; }
trap 'stop; rm -rf "${TMP}"' EXIT

cp -r "${MIG}" "${TMP}/recorded"
cp -r "${MIG}" "${TMP}/fixed"
for p in docs/preview-replay-policy-2026-12-28.patch docs/preview-feed-fetch-replay-2026-12-28.patch; do
  patch -s -R -d "${TMP}/recorded" -p3 < "${p}"
done
# The migrations as production recorded them before the fix, and the adapted files alone.
# The later page-list migration carries the same check, so it is left out of both.
rm "${TMP}/recorded/${FIX}" "${TMP}/recorded/${LIST}"
cp -r "${TMP}/fixed" "${TMP}/adapted"; rm "${TMP}/adapted/${FIX}" "${TMP}/adapted/${LIST}"

sql() { PGOPTIONS="-c client_min_messages=error" psql -qAtX -v ON_ERROR_STOP=1 "$@"; }
jobs() { sql -v allowed="$1" -f "${HERE}/preview-replay-jobs.sql"; }
fresh() {
  stop; rm -rf "${TMP}/pg"; mkdir "${TMP}/pg"
  if [ "$(id -u)" = 0 ]; then chown 65534 "${TMP}/pg"; fi
  "${AS[@]}" initdb -D "${TMP}/pg/d" -U supabase_admin -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
  "${AS[@]}" pg_ctl -D "${TMP}/pg/d" -l "${TMP}/pg/log" -w -o "-p ${PGPORT} -k ${TMP}/pg \
    -c listen_addresses='' -c shared_preload_libraries=pg_cron,pg_stat_statements \
    -c cron.launch_active_jobs=off -c pgsodium.enable_event_trigger=off -c wal_level=logical \
    -c jit=off -c fsync=off -c max_locks_per_transaction=1024" start >/dev/null
  sql -U supabase_admin -c "create role postgres superuser login createrole createdb replication bypassrls"
  sql -f "${HERE}/preview-replay-platform.sql" >/dev/null
}
# On Supabase the postgres role is not a superuser. The older files need one here (event
# triggers, extensions), so it is taken away before the files under test.
demote() {
  sql -U supabase_admin >/dev/null <<'SQL'
grant anon, authenticated, service_role to postgres with admin option;
grant create on database postgres to postgres;
grant usage on schema vault, cron, net, auth, storage, extensions to postgres;
grant select, delete on all tables in schema vault to postgres;
grant execute on all functions in schema vault, cron, net to postgres;
grant select on all tables in schema cron, net to postgres;
alter role postgres nosuperuser;
SQL
}
# replay <dir> <from, exclusive> <to, inclusive> [check jobs from]: stops at the first
# failing file, like the integration, and leaves its version in FAILED.
replay() {
  local f v; FAILED=""
  for f in "$1"/*.sql; do
    v="$(basename "$f" | cut -c1-14)"
    [[ $v > $2 && ! $v > $3 ]] || continue
    if [ "$v" = "${STOP}" ]; then demote; fi
    if ! sql --single-transaction -f "$f" >"${TMP}/out" 2>&1; then FAILED="$v"; return 0; fi
    if [[ -n "${4:-}" && ! $v < $4 ]]; then jobs "" || { echo "FAIL: after ${v}"; exit 1; }; fi
  done
}
finished() { [ -z "${FAILED}" ] || { echo "FAIL: stopped at ${FAILED}"; cat "${TMP}/out"; exit 1; }; }
LAST=99999999999999

echo "1. A copy built from the migrations as recorded"
fresh
replay "${TMP}/recorded" 0 "${LAST}"
[ "${FAILED}" = "${STOP}" ] && grep -q "LOCKED: biomarker_category_map_admin_write" "${TMP}/out" \
  || { echo "FAIL: expected the biomarker lock to stop ${STOP}, got '${FAILED}'"; cat "${TMP}/out"; exit 1; }
echo "ok: it stops at ${STOP} on the biomarker lock"
jobs "mhc-shopify-prefetch=8"
echo "ok: mhc-shopify-prefetch queues eight requests there, and no other job queues any"

echo "2. That same copy continues from where it stopped, with the adapted files and the new migration"
replay "${TMP}/fixed" "$(basename "$(ls "${TMP}"/fixed/*.sql | awk -v s="${STOP}" -F/ 'substr($NF,1,14) < s' | tail -1)" | cut -c1-14)" "${LAST}"; finished
sql -f "${HERE}/preview-replay-policies.sql"
echo "ok: every later migration runs, and the four policies match live"
jobs ""
echo "ok: no scheduled job calls out"

echo "3. A fresh copy built from the adapted files alone, without the new migration"
fresh
replay "${TMP}/adapted" 0 "${LAST}" "${FEEDS}"; finished
sql -f "${HERE}/preview-replay-policies.sql"
echo "ok: all $(ls "${TMP}"/adapted/*.sql | wc -l) migrations run, and the four policies match live"
echo "ok: no scheduled job calls out after any migration from ${FEEDS} on"

# The health check reads tables of every part of the platform, and plpgsql finds a
# missing column only when it runs. run-system-health.sh has stand-ins; this is the
# whole schema. Twice: the second run reads back what the first one stored.
sql -c "select public.system_health_check()" -c "select public.system_health_check()" >/dev/null
[ "$(sql -c "select string_agg(check_id || ' ' || status, ', ' order by check_id collate \"C\") from public.system_health_state
  where check_id in ('accreditation_flags', 'catalogue_totals', 'complaints_unnotified', 'email_sender', 'price_sync_freeze', 'sitemap', 'yearly_partitions')")" \
  = "accreditation_flags ok, catalogue_totals ok, complaints_unnotified ok, price_sync_freeze ok, yearly_partitions ok" ] \
  || { echo "FAIL: the health check on the full schema"; sql -c "select check_id, status, detail from public.system_health_state order by 1"; exit 1; }
echo "ok: the health check runs on the full schema, and calls nobody without the service key"
jobs ""

# The rules of the health record, on the whole schema. The test always ends in an error
# that holds its result, so nothing it did stays. run-phr-record.sh runs it on GitHub. Two made-up accounts stand in for people.
sql -U supabase_admin -c "insert into auth.users (id, email) values
  ('5ec0d000-0000-4000-8000-00000000000a', 'a@example.test'), ('5ec0d000-0000-4000-8000-00000000000b', 'b@example.test')
  on conflict (id) do nothing" >/dev/null
sql -f "${HERE}/phr-record.test.sql" >"${TMP}/out" 2>&1 || true
grep -q "PHR_TEST_PASS" "${TMP}/out" && ! grep -q " FAIL " "${TMP}/out" \
  || { echo "FAIL: the health record"; cat "${TMP}/out"; exit 1; }
echo "ok: the health record keeps its consent, reading and deletion rules"

# run-security-records.sh has stand-ins and leaves out every check that needs the
# real schema (:real_schema). Here they run. The file rolls everything back.
if ! PGOPTIONS="-c client_min_messages=notice" psql -qAtX -v ON_ERROR_STOP=1 -f "${HERE}/security-records.test.sql" >"${TMP}/out" 2>&1; then
  echo "FAIL: the security records on the full schema"; grep -E "FAIL|ERROR" "${TMP}/out"; exit 1
fi
grep -q "Crux Control's figures still open" "${TMP}/out" || { echo "FAIL: the checks for the real schema did not run"; exit 1; }
echo "ok: the security records hold on the full schema ($(grep -c 'NOTICE:  ok' "${TMP}/out") checks)"

# Erasing a person, with a row in every table that names an account.
PGOPTIONS="-c client_min_messages=notice" psql -U supabase_admin -qAtX -v ON_ERROR_STOP=1 -f "${HERE}/erase-person-whole.test.sql" >"${TMP}/out" 2>&1 || true
grep -q "ERASE ON THE WHOLE SCHEMA: ALL PASSED" "${TMP}/out" \
  || { echo "FAIL: erasing a person on the full schema"; grep -E "FAIL|ERROR|DETAIL" "${TMP}/out"; exit 1; }
echo "ok: a person is erased from every table on the full schema ($(grep -c 'NOTICE:  ok' "${TMP}/out") checks)"

# The code guards trust src/integrations/supabase/types.ts, written by hand for a
# change that is not live yet. Here the change is in the database. The one known
# difference: six backup tables of 27/11/2026 that production dropped outside a
# migration. The biomarker lock refuses to drop them in a copy without its key.
SUPABASE_DB_URL="postgresql:///postgres?host=${PGHOST}&port=${PGPORT}&user=postgres" \
  GITHUB_ACTIONS="" node scripts/check-types-match-live.mjs >"${TMP}/out" 2>&1 || true
expected="$(for t in biomarker_category_map biomarker_hub clinical_loinc_mappings clinical_snomed_mappings \
  known_scrape_junk_labels provider_test_biomarkers; do echo "  ${t}_backup_20261127: in the database, not in the types"; done)"
[ "$(tail -n +2 "${TMP}/out")" = "${expected}" ] \
  || { echo "FAIL: the types and the migrations differ"; cat "${TMP}/out"; exit 1; }
echo "ok: the generated types match what the migrations build, six known backup tables aside"

echo "4. Live: the adapted policy block changes nothing, and the feeds still run"
sql -c "delete from vault.secrets where name = 'biomarker_lock_key'"
sql --single-transaction -f "${TMP}/fixed/${STOP}"_*.sql
sql -f "${HERE}/preview-replay-policies.sql"
echo "ok: with live's policies it needs no key and changes nothing"
sql -c "insert into vault.secrets (name, secret) values ('mhc_sync_secret', 'test-secret')"
state="select md5(string_agg(url || headers::text || timeout_milliseconds, '|' order by id)) from net.http_request_queue"
acl="select proowner::regrole || proacl::text || prosecdef || proconfig::text from pg_proc where proname = 'mhc_prefetch_shopify_feeds'"
sql --single-transaction -f "${TMP}/recorded/20261214043659_remove_lola_from_shopify_prefetch_20261214.sql"
access="$(sql -c "${acl}")"
sql -c "select public.mhc_prefetch_shopify_feeds()" >/dev/null; before="$(sql -c "${state}")"
sql -c "delete from net.http_request_queue"
sql --single-transaction -f "${MIG}/${FIX}"
sql --single-transaction -f "${MIG}/${LIST}"
[ "$(sql -c "select public.mhc_prefetch_shopify_feeds()")" = 8 ] && [ "$(sql -c "${state}")" = "${before}" ] \
  && [ "$(sql -c "${acl}")" = "${access}" ] || { echo "FAIL: the live fetch changed"; exit 1; }
echo "ok: with the secret, the same eight requests go out, with the same owner and grants"
for change in "update vault.secrets set secret = ' ' where name = 'mhc_sync_secret'" \
  "delete from vault.secrets where name = 'mhc_sync_secret'"; do
  sql -c "${change}"
  if sql -c "select public.mhc_prefetch_shopify_feeds()" >"${TMP}/out" 2>&1 \
    || ! grep -q "Missing Vault secret: mhc_sync_secret" "${TMP}/out"; then
    echo "FAIL: a missing or blank secret must raise"; exit 1
  fi
done
echo "ok: a blank or missing secret raises an error, never a silent stop"
echo "PREVIEW REPLAY: ALL PASSED"
