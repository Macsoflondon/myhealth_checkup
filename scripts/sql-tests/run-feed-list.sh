#!/usr/bin/env bash
# Checks migration 20261228103300 on a throwaway
# database: the manual price sync and the feed fetch use one list of feed pages.
#
# Needs a disposable PostgreSQL 14+ server. Never point it at a real project.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-feed-list.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
HERE=scripts/sql-tests
MIG=supabase/migrations
FIX="${MIG}/20261228103300_price_sync_one_feed_page_list.sql"
DB="${FEED_LIST_TEST_DB:-feed_list_test}"
TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"; psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT
q() { PGOPTIONS="-c client_min_messages=warning" psql -d "${DB}" -qAtX -v ON_ERROR_STOP=1 "$@"; }
cases() { psql -d "${DB}" -qX -v ON_ERROR_STOP=1 -v fault="$1" -f "${HERE}/feed-list.test.sql" 2>&1 | grep -E "ok:|FAIL|ERROR"; }

PGOPTIONS="-c client_min_messages=warning" \
  psql -qX -v ON_ERROR_STOP=1 -c "drop database if exists ${DB}" -c "create database ${DB}"
{
  q -f "${HERE}/price-sync-stubs.sql"
  q -c "alter table vault.decrypted_secrets add column created_at timestamptz not null default now()"
  # As on Supabase, where new functions are callable by the browser roles until revoked.
  q -c "alter default privileges in schema public grant execute on functions to anon, authenticated, service_role"
  grep "^SELECT cron.schedule('mhc-" "${MIG}/20260927190000_reconcile_out_of_band_production_state.sql" \
    | grep -v "mhc-nightly-scrape-health-check" | q
  q -f "${MIG}/20261014120000_mhc_shopify_feed_prefetch.sql"
  q -f "${MIG}/20261018130000_mhc_manual_price_sync.sql"
  grep -v "randox-kit-images" "${MIG}/20261127031202_mhc_sync_secret_in_header.sql" | q
  q -f "${MIG}/20261127213546_mhc_edge_price_sync_schedule.sql"
  q -f "${MIG}/20261214043659_remove_lola_from_shopify_prefetch_20261214.sql"
  q -f "${MIG}/20261228064245_d2dc3990-1c99-4689-a4d5-5be818691c22.sql"
  q -f "${MIG}/20261228095038_mhc_sync_secret_requires_vault_entry.sql"
  q -f "${MIG}/20261228101344_mhc_prefetch_shopify_feeds_requires_sync_secret.sql"
} >/dev/null 2>"${TMP}/err" || { cat "${TMP}/err"; exit 1; }

# What the scheduled fetch sends, and who may run the three existing functions.
fetched() {
  q -c "truncate net.requests" -c "do \$\$ begin perform public.mhc_prefetch_shopify_feeds(); end \$\$" \
    -c "select url || headers::text from net.requests order by id"
}
access() {
  q -c "select proname, proowner::regrole, proacl::text, prosecdef, proconfig::text from pg_proc
        where proname in ('mhc_prefetch_shopify_feeds', 'admin_request_price_sync', 'mhc_price_sync_jobs') order by 1"
}
fetched > "${TMP}/fetched"; access > "${TMP}/access"
q -c "create table public.expected_feeds as select url from net.requests order by id" -c "truncate public.mhc_feed_requests"

echo "1. The fault, with the functions as they are"
cases 1

echo "2. The new migration, run twice"
q -f "${FIX}"; q -f "${FIX}"
cases 0
fetched | cmp - "${TMP}/fetched" && access | cmp - "${TMP}/access"
echo "ok: the scheduled fetch sends the same eight requests, with the same owners and grants"
q -c "begin" -c "delete from vault.decrypted_secrets" -c "select public.mhc_prefetch_shopify_feeds()" >"${TMP}/out" 2>&1 \
  && { echo "FAIL: the fetch must still raise without the secret"; exit 1; }
grep -q "Missing Vault secret: mhc_sync_secret" "${TMP}/out" || { cat "${TMP}/out"; exit 1; }
echo "ok: the fetch still raises without the secret"

echo "3. The full manual price sync suite"
q -c "truncate net.requests" -c "truncate public.mhc_feed_requests" -c "drop table public.expected_feeds"
# 30/12/2026: the suite also checks that a cut-off cycle is not Synced.
q -f "${MIG}/20261230110000_price_sync_cycle_status.sql"
# 31/12/2026: and that the queue keeps each answer.
q -f "${MIG}/20261231180000_price_sync_queue_and_status.sql"
psql -d "${DB}" -qX -v ON_ERROR_STOP=1 -f "${HERE}/price-sync.test.sql" 2>&1 | grep -E "FAIL|ERROR|all eight|ALL PASSED"
echo "FEED LIST: ALL PASSED"
