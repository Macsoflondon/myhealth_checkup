#!/usr/bin/env bash
# Checks migration 20270102165200 (review listings) and its rollback on a throwaway database, on top of the ratings
# migration it changes.
# Needs a disposable PostgreSQL server; never point it at a real project.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-review-listings.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${REVIEW_LISTINGS_TEST_DB:-review_listings_test}"
MIGRATION=supabase/migrations/20270102165200_review_score_listings.sql
ROLLBACK="$(mktemp)"
psql -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'rm -f "${ROLLBACK}"; psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT
# The rollback exactly as written in the migration's comments.
sed -n '/^-- begin;$/,$p' "${MIGRATION}" | sed 's/^-- //' > "${ROLLBACK}"
psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 -v rollback="${ROLLBACK}" \
  -f scripts/sql-tests/review-listings.test.sql 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
