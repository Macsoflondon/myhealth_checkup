#!/usr/bin/env bash
# Replays the manual price sync migration (twice, to prove it re-runs cleanly)
# on a throwaway database with stubbed pg_net, pg_cron, Vault and has_role,
# loads the 14 real mhc-* cron jobs, moves them to the header form
# (20261127031202), then
# runs the scenario checks in price-sync.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-price-sync.sh
# The script creates and drops a database named price_sync_test (override
# with PRICE_SYNC_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${PRICE_SYNC_TEST_DB:-price_sync_test}"
HERE=scripts/sql-tests

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}

run "${HERE}/price-sync-stubs.sql"
# The production mhc-* sync jobs, exactly as the reconciliation migration
# schedules them.
grep "^SELECT cron.schedule('mhc-" supabase/migrations/20260927190000_reconcile_out_of_band_production_state.sql \
  | grep -v "mhc-nightly-scrape-health-check" \
  | PGOPTIONS="-c client_min_messages=warning" psql -d "${DB}" -q -v ON_ERROR_STOP=1 >/dev/null
run supabase/migrations/20261014120000_mhc_shopify_feed_prefetch.sql
run supabase/migrations/20261018130000_mhc_manual_price_sync.sql
run supabase/migrations/20261018130000_mhc_manual_price_sync.sql
# 27/11/2026: the jobs send the secret in the x-mhc-sync-secret header, never the URL.
grep -v "randox-kit-images" supabase/migrations/20261127031202_mhc_sync_secret_in_header.sql \
  | PGOPTIONS="-c client_min_messages=warning" psql -d "${DB}" -q -v ON_ERROR_STOP=1 >/dev/null
# 27/11/2026: EDGE joins, so there are nine providers.
run supabase/migrations/20261127213546_mhc_edge_price_sync_schedule.sql
# 28/12/2026: a request also needs a two-step (aal2) session.
run supabase/migrations/20261228064245_d2dc3990-1c99-4689-a4d5-5be818691c22.sql
# 28/12/2026: one list of eight feed pages for the fetch and the manual sync.
run supabase/migrations/20261228103300_price_sync_one_feed_page_list.sql
# 30/12/2026: a cycle that was cut off or is still running is not Synced.
run supabase/migrations/20261230110000_price_sync_cycle_status.sql
# 31/12/2026: one queue request at a time, kept answers, one run of each part in the last sync.
run supabase/migrations/20261231180000_price_sync_queue_and_status.sql
run supabase/migrations/20261231180000_price_sync_queue_and_status.sql

# Two admins press Sync now in the same moment. The first call holds its
# transaction open for a second, as a slow feed fetch would.
admin="select set_config('test.uid', '00000000-0000-4000-8000-000000000001', false), set_config('test.admin', 'on', false), set_config('request.jwt.claims', '{\"aal\":\"aal2\"}', false);"
request="select public.admin_request_price_sync('randox');"
psql -d "${DB}" -q -v ON_ERROR_STOP=1 -c "${admin} begin; ${request} select pg_sleep(1.5); commit;" >/dev/null &
first=$!
sleep 0.5
psql -d "${DB}" -q -v ON_ERROR_STOP=1 -c "${admin} ${request}" >/dev/null
wait "${first}"
queued=$(psql -d "${DB}" -qAt -c "select count(*) from public.mhc_manual_runs where provider_id = 'randox'")
if [ "${queued}" != 1 ]; then
  echo "FAIL: two requests in the same moment queued Randox ${queued} times"
  exit 1
fi
echo "ok: two requests in the same moment queue one sync"
psql -d "${DB}" -q -c "truncate public.mhc_manual_runs, net.requests" >/dev/null

PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/price-sync.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
