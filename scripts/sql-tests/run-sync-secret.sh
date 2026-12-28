#!/usr/bin/env bash
# Checks docs/preview-sync-secret-review-2026-12-28.sql and its replay patch on
# throwaway databases: a copy without the Vault secret must send nothing to the
# live project, and with the secret every scheduled and manual sync is unchanged.
#
# Needs a disposable PostgreSQL 14+ server and `patch`. Never point it at a real project.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-sync-secret.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
HERE=scripts/sql-tests
MIG=supabase/migrations
DRAFT=docs/preview-sync-secret-review-2026-12-28.sql
RPC="${MIG}/20260930151340_launch_blockers_funnel_insert_and_mhc_sync_secret_rpc.sql"
DB="${SYNC_SECRET_TEST_DB:-sync_secret_test}"
TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"; psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

# The replay patch must apply cleanly to the committed migration.
patch -s -o "${TMP}/rpc-adapted.sql" "${RPC}" docs/preview-sync-secret-replay-2026-12-28.patch

q() { PGOPTIONS="-c client_min_messages=warning" psql -d "${DB}" -q -v ON_ERROR_STOP=1 "$@" >/dev/null; }

# build <file that creates mhc_sync_secret()>: a database replayed as far as the
# header-form jobs, with no secret in Vault, as on a preview copy.
build() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -q -v ON_ERROR_STOP=1 -c "drop database if exists ${DB}" -c "create database ${DB}"
  q -f "${HERE}/price-sync-stubs.sql"
  q -f "${HERE}/sync-secret-stubs.sql"
  q -f "$1"
  grep "^SELECT cron.schedule('mhc-" "${MIG}/20260927190000_reconcile_out_of_band_production_state.sql" \
    | grep -v "mhc-nightly-scrape-health-check" | q
  q -f "${MIG}/20261014120000_mhc_shopify_feed_prefetch.sql"
  q -f "${MIG}/20261018130000_mhc_manual_price_sync.sql"
}
headers() { q -f "${MIG}/20261127031202_mhc_sync_secret_in_header.sql"; }
edge() { q -f "${MIG}/20261127213546_mhc_edge_price_sync_schedule.sql"; }

# expect <label> <sent> <failed> <header value, or NULL>
expect() {
  psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 -v label="$1" -v sent="$2" -v failed="$3" -v header="$4" \
    -f "${HERE}/sync-secret.test.sql" 2>&1 | grep -E "ok:|FAIL|ERROR"
}
secret() { q -c "insert into vault.decrypted_secrets (name, decrypted_secret) values ('mhc_sync_secret', '$1')"; }

echo "1. The cause, with the migrations as they are today"
build "${RPC}"
expect "secret in the URL (before 20261127031202): a copy sends nothing" 0 14 NULL
headers; edge
expect "secret in the header (since 20261127031202): a copy calls live without it" 16 0 NULL

echo "2. The draft on a database with today's function"
q -f "${DRAFT}"
expect "secret missing: every job fails inside the copy, nothing is sent" 0 16 NULL
secret "   "
expect "secret blank: nothing is sent" 0 16 NULL
q -c "delete from vault.decrypted_secrets"
secret test-secret
expect "secret present: all 16 jobs send it, as before" 16 0 test-secret
q -f "${DRAFT}"
q -f "${HERE}/sync-secret-access.test.sql"
echo "ok: grants, owner rights and search path are unchanged, and the draft re-runs"

echo "3. A copy that replays the adapted file and stops before any newer migration"
build "${TMP}/rpc-adapted.sql"
headers; edge
expect "the adapted file alone stops all 16 jobs" 0 16 NULL
q -f "${HERE}/sync-secret-access.test.sql"

echo "4. The manual price sync, full scenario suite, with the draft in place"
build "${RPC}"
q -f "${DRAFT}"
secret test-secret
headers
q -f "${MIG}/20261228064245_d2dc3990-1c99-4689-a4d5-5be818691c22.sql"
q -c "delete from cron.job where jobname = 'randox-kit-images'"
psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/price-sync.test.sql" 2>&1 | grep -E "FAIL|ERROR|ALL PASSED"
echo "SYNC SECRET: ALL PASSED"
