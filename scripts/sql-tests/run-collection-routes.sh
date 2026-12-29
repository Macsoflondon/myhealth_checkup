#!/usr/bin/env bash
# Checks 20261229130000_collection_routes_and_fees.sql on a throwaway database:
# loads real tests as they were stored on 29/12/2026, runs the migration twice
# and compares the public listing with what each provider charges. The same
# file of real tests drives src/lib/__tests__/collection-routes.test.ts, so the
# SQL and the TypeScript cannot drift apart.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-collection-routes.sh
# The script creates and drops a database named collection_routes_test (override
# with COLLECTION_ROUTES_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${COLLECTION_ROUTES_TEST_DB:-collection_routes_test}"
HERE=scripts/sql-tests
FIXTURE=src/lib/__tests__/fixtures/collection-routes.json

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

sql() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 "$@" >/dev/null
}

sql -f "${HERE}/collection-routes-stubs.sql"
# The rules as first added, without that migration's older copy of the view.
sed '/^CREATE OR REPLACE VIEW/,$d' supabase/migrations/20261019113000_provider_collection_fee_rules.sql | sql
sql -v fixture="$(cat "${FIXTURE}")" <<'SQL'
insert into public.provider_tests
select r.* from jsonb_array_elements(:'fixture'::jsonb -> 'tests') t
cross join lateral jsonb_populate_record(null::public.provider_tests, t.value -> 'before' || '{"is_active": true, "scraped_at": "2026-12-29T00:00:00Z", "updated_at": "2026-12-29T00:00:00Z"}') r;
insert into public.provider_test_mapping (provider_id, provider_test_id, sample_type, clinical_review_type, clinical_review_fee)
select t.value #>> '{before,provider_id}', t.value #>> '{before,provider_test_id}',
  t.value #>> '{mapping,sample_type}', t.value #>> '{mapping,clinical_review_type}', (t.value #>> '{mapping,clinical_review_fee}')::numeric
from jsonb_array_elements(:'fixture'::jsonb -> 'tests') t where t.value ? 'mapping';
SQL
sql -f supabase/migrations/20261216113933_unified_provider_tests_precomputed_listing.sql
sql -c "grant select on public.unified_provider_tests to anon, authenticated, service_role"
sed -n '/^CREATE VIEW public.api_v1_tests/,/^FROM base b/p;/^LEFT JOIN public.provider_metadata pm/{p;q}' \
  supabase/migrations/20260927200639_public_api_v1_correctness_pass.sql | sql
# As production runs it: one transaction, here while a refresh of the listing is
# half way. The refresh takes its lock and then reads provider_tests. When the
# migration took that lock late, Postgres had to end one of the two.
sql <<'SQL' &
begin;
select pg_advisory_xact_lock(hashtextextended('cache.refresh_unified_provider_tests', 0));
select pg_sleep(2);
select count(*) from public.provider_tests;
commit;
SQL
REFRESH=$!
sleep 0.5
sql --single-transaction -f supabase/migrations/20261229130000_collection_routes_and_fees.sql
wait "${REFRESH}"
echo "ok: the migration waits for a refresh that is half way, and both finish"
sql -f supabase/migrations/20261229130000_collection_routes_and_fees.sql
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -v fixture="$(cat "${FIXTURE}")" \
    -f "${HERE}/collection-routes.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
