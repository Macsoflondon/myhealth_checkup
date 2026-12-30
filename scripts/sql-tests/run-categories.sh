#!/usr/bin/env bash
# Replays the category page migrations on a throwaway database:
# once on an empty copy, then twice over a few rows in the state production had, and runs the
# scenario checks in categories.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on. Point libpq at it, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-categories.sh
# The script creates and drops a database named categories_test (override with
# CATEGORIES_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${CATEGORIES_TEST_DB:-categories_test}"
HERE=scripts/sql-tests
MIG=supabase/migrations

run() { PGOPTIONS="-c client_min_messages=warning" psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 "$@" >/dev/null; }
fresh() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
  run -f "${HERE}/categories-stubs.sql"
}
migrate() {
  run --single-transaction -f "${MIG}"/*_category_pages_and_confirmed_tests.sql
  run --single-transaction -f "${MIG}"/*_category_rules_applied.sql
  run --single-transaction -f "${MIG}"/*_category_review_counts_every_section.sql
}
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

fresh
migrate
echo "ok: the migrations run on an empty copy"

fresh
run <<'SQL'
insert into categories (id, slug, name) values
  ('00000000-0000-4000-a000-000000000001', 'general-health', 'General Health'),
  ('00000000-0000-4000-a000-000000000002', 'sexual-health', 'Sexual Health'),
  ('00000000-0000-4000-a000-000000000003', 'antibody', 'Antibody Tests');
insert into category_aliases (category_id, alias, match_type) values
  ('00000000-0000-4000-a000-000000000001', 'general health', 'contains'),
  ('00000000-0000-4000-a000-000000000002', 'sexual', 'contains');
insert into provider_section_category_map (provider_id, source_section, canonical_category, needs_review) values
  ('medichecks', 'diabetes', 'general-health', true),
  ('medichecks', 'allergy-testing', 'allergy', false),
  ('goodbody-clinic', 'digestive-health', 'gut-health', false),
  ('goodbody', 'hormones', 'hormones', false);
insert into provider_tests (id, provider_id, test_name, category, canonical_category, url, is_active) values
  ('00000000-0000-4000-8000-000000000001', 'clinilabs', 'ABO Type (Blood Grouping) Blood Test', 'Single Marker', 'sexual-health', 'https://www.clinilabs.co.uk/products/abo-type-blood-grouping', true),
  ('00000000-0000-4000-8000-000000000002', 'medichecks', 'Diabetes (HbA1c) Blood Test', 'Diabetes', 'general-health', 'https://www.medichecks.com/products/diabetes-hba1c-blood-test-2', true),
  ('00000000-0000-4000-8000-000000000003', 'clinilabs', 'Apolipoprotein A1 (APO A1) Blood Test', 'Single Marker', 'heart', 'https://www.clinilabs.co.uk/products/apolipoprotein-a1-apo-a1', true);
insert into provider_tests (id, provider_id, test_name, category, canonical_category, url, is_active, updated_at) values
  ('00000000-0000-4000-8000-000000000004', 'medichecks', 'Retired Heart Test', 'Heart Health', 'heart', 'https://www.medichecks.com/products/retired-heart-test', false, now() - interval '1 day');
insert into category_test_mapping (category_id, provider_test_id) values
  ('00000000-0000-4000-a000-000000000003', '00000000-0000-4000-8000-000000000001');
SQL
migrate
migrate
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 -f "${HERE}/categories.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
