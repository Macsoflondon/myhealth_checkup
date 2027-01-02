#!/usr/bin/env bash
# Checks the provider record migrations on a throwaway database:
#   20270102174300_provider_accreditations.sql
#   20270102174301_stored_total_follows_the_listing.sql
#   20270102174302_listing_record_total_routes_and_stock.sql
#   20270102174303_accreditation_register_check.sql (accreditation-register.test.sql)
# It builds the listing as production has it (the real tests of
# src/lib/__tests__/fixtures/collection-routes.json, through migration
# 20261229130000), keeps a copy, runs the three migrations twice, and then:
#   - runs the collection routes assertions again, so every real test still
#     shows the fee and total its provider charges;
#   - compares the listing with the copy, column by column and row by row;
#   - runs the scenarios in provider-record.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-provider-record.sh
# The script creates and drops a database named provider_record_test (override
# with PROVIDER_RECORD_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${PROVIDER_RECORD_TEST_DB:-provider_record_test}"
HERE=scripts/sql-tests
MIG=supabase/migrations
FIXTURE=src/lib/__tests__/fixtures/collection-routes.json

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

sql() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 "$@" >/dev/null
}
checks() {
  PGOPTIONS="-c client_min_messages=notice" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -v fixture="$(cat "${FIXTURE}")" -f "$1" 2>&1 \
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

# Twice, each file in one transaction, as production runs them.
for round in 1 2; do
  for file in "${MIG}"/*_provider_accreditations.sql "${MIG}"/*_stored_total_follows_the_listing.sql "${MIG}"/*_listing_record_total_routes_and_stock.sql; do
    sql --single-transaction -f "${file}"
  done
done
echo "ok: the three migrations run twice"

echo "Collection routes, on the listing as it now is:"
checks "${HERE}/collection-routes.test.sql"
echo "Provider record:"
checks "${HERE}/provider-record.test.sql"

# A correction that would move a date is refused. A trigger the correction does
# not switch off (its name starts like this package's own) stands in for a fault.
OUT="$(mktemp)"
trap 'rm -f "${OUT}"; psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT
sql <<'SQL'
create function public.noisy() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger zz_provider_tests_noisy before update on public.provider_tests
  for each row execute function public.noisy();
alter table public.provider_tests disable trigger zz_provider_tests_expected_total;
alter table public.provider_tests disable trigger zz_provider_tests_accreditation_flags;
update public.provider_tests set total_expected_cost = 1 where provider_test_id = 's1';
update public.provider_tests set lab_ukas_accredited = true where provider_test_id = 's3';
alter table public.provider_tests enable trigger zz_provider_tests_expected_total;
alter table public.provider_tests enable trigger zz_provider_tests_accreditation_flags;
create table public.noisy_before as
select id, updated_at, total_expected_cost, lab_ukas_accredited from public.provider_tests;
SQL
for file in "${MIG}"/*_provider_accreditations.sql "${MIG}"/*_stored_total_follows_the_listing.sql; do
  if sql --single-transaction -f "${file}" 2>"${OUT}"; then
    echo "FAIL: $(basename "${file}") moved a date and did not stop"; exit 1
  fi
  grep -q "a date on provider_tests moved. Nothing was changed." "${OUT}" \
    || { echo "FAIL: $(basename "${file}") stopped for another reason"; cat "${OUT}"; exit 1; }
done
sql <<'SQL'
do $$
begin
  if exists (
    select 1 from public.noisy_before b join public.provider_tests t using (id)
    where (b.updated_at, b.total_expected_cost, b.lab_ukas_accredited)
      is distinct from (t.updated_at, t.total_expected_cost, t.lab_ukas_accredited)
  ) or exists (
    select 1 from pg_trigger where tgrelid = 'public.provider_tests'::regclass and not tgisinternal and tgenabled <> 'O'
  ) then
    raise exception 'FAIL: a refused correction left something changed';
  end if;
end $$;
drop trigger zz_provider_tests_noisy on public.provider_tests;
SQL
echo "ok: a correction that would move a date is refused, and nothing is changed or left switched off"
for file in "${MIG}"/*_provider_accreditations.sql "${MIG}"/*_stored_total_follows_the_listing.sql; do
  sql --single-transaction -f "${file}"
done
sql <<'SQL'
do $$
begin
  if exists (
    select 1 from public.noisy_before b join public.provider_tests t using (id)
    where b.updated_at is distinct from t.updated_at
  ) or (select total_expected_cost from public.provider_tests where provider_test_id = 's1') is distinct from 130
    or (select lab_ukas_accredited from public.provider_tests where provider_test_id = 's3') is not null
  then
    raise exception 'FAIL: the correction did not put the total and the flag right quietly';
  end if;
end $$;
SQL
echo "ok: run again without the fault, the same correction puts the total and the flag right and moves no date"

# A later migration that changes the record can keep the dates still too: it
# switches the record's own trigger off for its change, then runs the same
# block as section 5 of 20270102174300 (taken from that file here).
sql -c "create table public.quiet_before as select id, updated_at from public.provider_tests"
{
  cat <<'SQL'
alter table public.provider_accreditations disable trigger provider_accreditations_reach_tests;
update public.provider_accreditations
set status = 'verified', reference = '1-1', covers_testing = true, checked_on = '2026-12-30'
where provider_id = 'lola-health' and scheme = 'cqc';
alter table public.provider_accreditations enable trigger provider_accreditations_reach_tests;
SQL
  sed -n '/^do \$\$$/,/^end \$\$;$/p' "${MIG}"/*_provider_accreditations.sql
} | sql --single-transaction
sql <<'SQL'
select cache.refresh_unified_provider_tests(true);
do $$
begin
  if exists (select 1 from public.provider_tests where provider_id = 'lola-health' and lab_cqc_regulated is not true)
    or exists (select 1 from public.unified_provider_tests where provider_id = 'lola-health' and lab_cqc_regulated is not true)
    or not exists (select 1 from public.unified_provider_tests where provider_id = 'lola-health')
    or exists (
      select 1 from public.quiet_before b join public.provider_tests t using (id)
      where b.updated_at is distinct from t.updated_at)
    or exists (
      select 1 from pg_trigger
      where tgrelid in ('public.provider_tests'::regclass, 'public.provider_accreditations'::regclass)
        and not tgisinternal and tgenabled <> 'O')
  then
    raise exception 'FAIL: a later change to the record was not applied quietly';
  end if;
end $$;
SQL
echo "ok: a later migration can raise a status, reach every test and the listing, and move no date"

# The register check, on the record as the checks above left it.
sql -c "create table public.register_before as select id, updated_at from public.provider_tests"
for round in 1 2; do
  sql --single-transaction -f "$(ls "${MIG}"/*_accreditation_register_check.sql)"
done
sql -c "select cache.refresh_unified_provider_tests(true)"
echo "Register check:"
checks "${HERE}/accreditation-register.test.sql"
echo "PROVIDER RECORD: ALL PASSED"

# The public API's views, built on the listing and the record above. Twice.
sql <<'SQL'
alter table public.provider_metadata add column if not exists website_url text;
create table public.biomarker_hub (
  id uuid primary key, name text, abbreviation text, category_consumer text,
  canonical_id uuid, status text not null);
create table public.provider_test_biomarkers (provider_test_id uuid, biomarker_id uuid);
grant select on public.biomarker_hub, public.provider_test_biomarkers, public.provider_metadata, public.provider_tests to service_role;
SQL
for round in 1 2; do
  sql --single-transaction -f "$(ls "${MIG}"/*_public_api_shown_accreditation_and_stock.sql)"
done
echo "Public API:"
checks "${HERE}/public-api.test.sql"
