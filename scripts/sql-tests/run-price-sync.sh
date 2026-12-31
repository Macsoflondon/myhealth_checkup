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

# 31/12/2026: each request leaves its change log row in its own transaction.
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/price-sync-record.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"

# 31/12/2026: what the delisting job may hide, what stays excluded, and the
# count beside a cleaned biomarker list. The stand-in table needs more columns.
PGOPTIONS="-c client_min_messages=warning" psql -d "${DB}" -q -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
alter table public.provider_tests
  add column test_name text, add column url text, add column price numeric,
  add column data_status text, add column updated_at timestamptz,
  add column scraped_at timestamptz, add column last_validated_at timestamptz,
  add column biomarkers_list jsonb, add column biomarker_count integer;
create table public.product_change_log (
  id bigint generated always as identity primary key, provider_test_id text, provider_id text,
  change_type text, old_value jsonb, new_value jsonb, changed_by text, created_at timestamptz default now()
);
create table public.known_scrape_junk_labels (label text primary key);
insert into public.known_scrape_junk_labels values ('Add to basket');
SQL
run supabase/migrations/20261026124821_provider_test_exclusions.sql
for file in 20261231140000_delisting_needs_a_whole_cycle 20261231140100_excluded_products_known_by_name \
  20261231140200_junk_labels_leave_the_advertised_count; do
  run "supabase/migrations/${file}.sql"
  run "supabase/migrations/${file}.sql"
done
PGOPTIONS="-c client_min_messages=warning" psql -d "${DB}" -q -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create trigger trg_strip_biomarker_junk before insert or update of biomarkers_list on public.provider_tests
  for each row execute function public.strip_biomarker_junk();
SQL
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/delisting.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
