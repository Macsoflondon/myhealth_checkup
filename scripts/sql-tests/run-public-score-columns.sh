#!/usr/bin/env bash
# Checks docs/access-rules-review-2026-12-31-scores.sql on a throwaway database.
# Needs a disposable PostgreSQL server; never point it at a real project.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-public-score-columns.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${PUBLIC_SCORE_COLUMNS_TEST_DB:-public_score_columns_test}"
psql -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT
psql -d "${DB}" -qAt -v ON_ERROR_STOP=1 -f scripts/sql-tests/public-score-columns.test.sql 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
