#!/usr/bin/env bash
# Replays the migrations behind Crux Control's figures (twice, to prove they
# re-run cleanly) on a throwaway database with stubbed tables, then runs the
# scenario checks in control-figures.test.sql.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
# Point libpq at it with the usual variables, e.g.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-control-figures.sh
# The script creates and drops a database named control_figures_test (override
# with CONTROL_FIGURES_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${CONTROL_FIGURES_TEST_DB:-control_figures_test}"
HERE=scripts/sql-tests

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

run() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "$1" >/dev/null
}

run "${HERE}/supabase-stubs.sql"
run "${HERE}/control-figures-stubs.sql"
# A sale and its end, as the history holds them, for the price backfill.
psql -d "${DB}" -q -v ON_ERROR_STOP=1 <<'SQL'
insert into public.provider_tests (id, provider_id, test_name, price, biomarker_count, biomarkers_list)
values ('30000000-0000-0000-0000-000000000001', 'medichecks', 'On sale', 30, 1, '["Iron"]');
insert into public.provider_test_history (provider_test_id, provider_id, test_name, price, snapshot_at)
select '30000000-0000-0000-0000-000000000001', 'medichecks', 'On sale', p, timestamptz '2026-09-01' + d * interval '1 day'
from (values (30, 1), (30, 2), (25, 3), (25, 4), (null, 5), (30, 6)) v(p, d);
-- A price that flips within one day (4 September), and one that ends a day
-- where it began (5 September). Then a history that starts with a change.
insert into public.provider_tests (id, provider_id, test_name, price, biomarker_count, biomarkers_list) values
  ('30000000-0000-0000-0000-000000000002', 'randox', 'Flipped', 178, 1, '["Iron"]'),
  ('30000000-0000-0000-0000-000000000003', 'clinilabs', 'Changed on its first day', 40, 1, '["Iron"]');
insert into public.provider_test_history (provider_test_id, provider_id, test_name, price, snapshot_at)
select '30000000-0000-0000-0000-000000000002', 'randox', 'Flipped', p, timestamptz '2026-09-03 12:00+00' + m * interval '1 minute'
from (values (209, 0), (209, 1740), (178, 1749), (209, 1751), (178, 1752), (209, 1761), (178, 1762),
             (178, 3000), (150, 3010), (178, 3020)) v(p, m);
insert into public.provider_test_history (provider_test_id, provider_id, test_name, price, snapshot_at)
select '30000000-0000-0000-0000-000000000003', 'clinilabs', 'Changed on its first day', p, timestamptz '2026-09-21 09:00+00' + h * interval '1 hour'
from (values (50, 0), (40, 3)) v(p, h);
SQL
# mcp_price_movements also reads the price log, which holds no row in production.
PGOPTIONS="-c client_min_messages=warning" psql -d "${DB}" -q -v ON_ERROR_STOP=1 -c "create table public.price_history (
  test_id text, provider text, old_price numeric, new_price numeric, change_percentage numeric,
  availability_changed boolean, changed_at timestamptz)"
for pass in 1 2; do
  run supabase/migrations/20261229160000_biomarker_validation_lists_every_gap.sql
  run supabase/migrations/20261229160100_admin_operations_figures.sql
  run supabase/migrations/20261229160200_provider_price_changes.sql
  run supabase/migrations/20261229170000_platform_health_counts_links_in_use.sql
  run supabase/migrations/20261231140300_price_movements_read_recorded_changes.sql
  run supabase/migrations/20270101193000_live_metrics_counts_qualified_clicks.sql
done
PGOPTIONS="-c client_min_messages=notice" \
  psql -d "${DB}" -q -v ON_ERROR_STOP=1 -f "${HERE}/control-figures.test.sql" 2>&1 \
  | grep -E "ok:|FAIL|ERROR|ALL PASSED"
