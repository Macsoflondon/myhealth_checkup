#!/usr/bin/env bash
# Checks migration 20270102125200 and its rollback on a throwaway database.
# Needs a disposable PostgreSQL server; never point it at a real project.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-provider-stated-ratings.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${STATED_RATINGS_TEST_DB:-provider_stated_ratings_test}"
MIGRATION=supabase/migrations/20270102125200_provider_stated_ratings.sql
ROLLBACK="$(mktemp)"
psql -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'rm -f "${ROLLBACK}"; psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT
# The rollback exactly as written in the migration's comments.
sed -n '/^-- begin;$/,$p' "${MIGRATION}" | sed 's/^-- //' > "${ROLLBACK}"
psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 -v rollback="${ROLLBACK}" \
  -f scripts/sql-tests/provider-stated-ratings.test.sql 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
