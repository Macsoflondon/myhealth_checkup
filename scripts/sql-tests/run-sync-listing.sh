#!/usr/bin/env bash
# Checks the listing migrations of the price syncs on a throwaway database:
#   20261231195000_counts_as_the_provider_words_them.sql
#   20261231195100_listing_count_wording_and_no_guessed_sample.sql
#   20261231195200_medical_diagnosis_fee_as_each_page_states.sql
# It builds the listing as run-provider-record.sh does, keeps a copy, runs the
# three files twice, compares every row with the copy, and runs the scenarios
# in sync-listing.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-sync-listing.sh
# The script creates and drops a database named sync_listing_test (override
# with SYNC_LISTING_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${SYNC_LISTING_TEST_DB:-sync_listing_test}"
HERE=scripts/sql-tests
MIG=supabase/migrations
FIXTURE=src/lib/__tests__/fixtures/collection-routes.json
PANEL_CASES=src/lib/__tests__/fixtures/panel-wording.json

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

sql() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 "$@" >/dev/null
}
checks() {
  PGOPTIONS="-c client_min_messages=notice" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -v fixture="$(cat "${FIXTURE}")" \
    -v panel_cases="$(cat "${PANEL_CASES}")" -f "$1" 2>&1 \
    | grep -E "ok:|FAIL|ERROR|ALL PASSED"
}

# The listing as production has it, as run-collection-routes.sh builds it.
sql -f "${HERE}/collection-routes-stubs.sql"
sed '/^CREATE OR REPLACE VIEW/,$d' "${MIG}/20261019113000_provider_collection_fee_rules.sql" | sql
sql -v fixture="$(cat "${FIXTURE}")" <<'SQL'
insert into public.provider_tests
select r.* from jsonb_array_elements(:'fixture'::jsonb -> 'tests') t
cross join lateral jsonb_populate_record(null::public.provider_tests, t.value -> 'before' || '{"is_active": true, "scraped_at": "2026-12-29T00:00:00Z", "updated_at": "2026-12-29T00:00:00Z"}') r;
insert into public.provider_test_mapping (provider_id, provider_test_id, sample_type, clinical_review_type, clinical_review_fee)
select t.value #>> '{before,provider_id}', t.value #>> '{before,provider_test_id}',
  t.value #>> '{mapping,sample_type}', t.value #>> '{mapping,clinical_review_type}', (t.value #>> '{mapping,clinical_review_fee}')::numeric
from jsonb_array_elements(:'fixture'::jsonb -> 'tests') t where t.value ? 'mapping';
SQL
sql -f "${MIG}/20261216113933_unified_provider_tests_precomputed_listing.sql"
sql -c "grant select on public.unified_provider_tests to anon, authenticated, service_role"
sed -n '/^CREATE VIEW public.api_v1_tests/,/^FROM base b/p;/^LEFT JOIN public.provider_metadata pm/{p;q}' \
  "${MIG}/20260927200639_public_api_v1_correctness_pass.sql" | sql
sql --single-transaction -f "${MIG}/20261229130000_collection_routes_and_fees.sql"
sql -f "${HERE}/provider-record-stubs.sql"

for file in "${MIG}"/*_provider_accreditations.sql "${MIG}"/*_stored_total_follows_the_listing.sql "${MIG}"/*_listing_record_total_routes_and_stock.sql; do
  sql --single-transaction -f "${file}"
done
sql <<'SQL'
-- The one column of the listing these files add that the stubs lack.
alter table public.provider_tests add column if not exists measurement_type text default 'biomarkers';
-- As production holds it: the sync stored the fee on every blood test it lists.
update public.provider_tests set clinic_phlebotomy_cost = 24
where provider_id = 'medical-diagnosis' and (sample_type is null or sample_type ~* 'venous|blood');
select cache.refresh_unified_provider_tests(true);
create table public.synced_before as select u.id, to_jsonb(u) as j from public.unified_provider_tests u;
create table public.synced_columns as
select a.attnum, a.attname::text as attname, format_type(a.atttypid, a.atttypmod) as type from pg_attribute a
where a.attrelid = 'public.unified_provider_tests'::regclass and a.attnum > 0 and not a.attisdropped;
SQL
for round in 1 2; do
  for file in "${MIG}"/*_counts_as_the_provider_words_them.sql "${MIG}"/*_listing_count_wording_and_no_guessed_sample.sql "${MIG}"/*_medical_diagnosis_fee_as_each_page_states.sql; do
    sql --single-transaction -f "${file}"
  done
done
sql -c "select cache.refresh_unified_provider_tests(false)"
echo "ok: the three migrations run twice"
checks "${HERE}/sync-listing.test.sql"

# The public API's views and the assistant's biomarker search on that listing.
sql <<'SQL'
alter table public.provider_metadata add column if not exists website_url text;
create table public.biomarker_hub (
  id uuid primary key, name text, abbreviation text, category_consumer text,
  canonical_id uuid, status text not null);
create table public.provider_test_biomarkers (provider_test_id uuid, biomarker_id uuid);
grant select on public.biomarker_hub, public.provider_test_biomarkers, public.provider_metadata, public.provider_tests to service_role;
SQL
sql --single-transaction -f "$(ls "${MIG}"/*_public_api_shown_accreditation_and_stock.sql)"
sed -n '/^CREATE OR REPLACE FUNCTION public.mcp_find_tests_by_biomarker/,/^GRANT EXECUTE/p' \
  "${MIG}/20261001090000_mcp_server_upgrade.sql" | sql
sql <<'SQL'
update public.provider_tests set biomarkers_list = '["Ferritin"]' where jsonb_typeof(biomarkers_list) is distinct from 'array';
select cache.refresh_unified_provider_tests(true);
create table public.api_before as select a.id, to_jsonb(a) as j from public.api_v1_tests a;
create table public.found_before as select public.mcp_find_tests_by_biomarker('e', null, 100) as j;
SQL
for round in 1 2; do
  sql --single-transaction -f "$(ls "${MIG}"/*_public_api_and_assistant_count_wording.sql)"
done
checks "${HERE}/count-wording.test.sql"
echo "SYNC LISTING SUITE: ALL PASSED"
