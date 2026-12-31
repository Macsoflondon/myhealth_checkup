#!/usr/bin/env bash
# Checks 20270101120000_stock_is_stored_only_when_read.sql on a throwaway
# database: the default goes, only the EDGE rows that hold it change, and no
# date moves. The migration runs twice.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on.
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-stock-state.sh
# The script creates and drops a database named stock_state_test (override with
# STOCK_STATE_TEST_DB). Never point it at a real Supabase project.
set -euo pipefail

cd "$(dirname "$0")/../.."
DB="${STOCK_STATE_TEST_DB:-stock_state_test}"
MIGRATION=supabase/migrations/20270101120000_stock_is_stored_only_when_read.sql

PGOPTIONS="-c client_min_messages=warning" \
  psql -v ON_ERROR_STOP=1 -qc "drop database if exists ${DB}" -c "create database ${DB}"
trap 'psql -qc "drop database if exists ${DB}" >/dev/null 2>&1 || true' EXIT

sql() {
  PGOPTIONS="-c client_min_messages=warning" \
    psql -d "${DB}" -q -v ON_ERROR_STOP=1 "$@" >/dev/null
}

sql <<'SQL'
create table public.provider_tests (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null,
  test_name text not null,
  in_stock boolean default true,
  updated_at timestamptz not null default now()
);
create function public.update_updated_at_column() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
-- The name says what the row must hold afterwards.
insert into public.provider_tests (provider_id, test_name, in_stock, updated_at) values
  ('sports-blood-tests', 'the default -> null', true, '2026-12-30'),
  ('sports-blood-tests', 'sold out by hand -> false', false, '2026-12-30'),
  ('sports-blood-tests', 'already empty -> null', null, '2026-12-30'),
  ('medichecks', 'read as on sale -> true', true, '2026-12-30'),
  ('medichecks', 'read as sold out -> false', false, '2026-12-30');
create trigger update_provider_tests_updated_at before update on public.provider_tests
  for each row execute function public.update_updated_at_column();
SQL

for _ in 1 2; do
  sql --single-transaction -f "${MIGRATION}"
done
echo "ok: the migration runs twice"

PGOPTIONS="-c client_min_messages=notice" psql -d "${DB}" -q -v ON_ERROR_STOP=1 2>&1 <<'SQL' | sed 's/^.*NOTICE: *//'
do $$
declare
  v_bad text;
begin
  select string_agg(test_name || ' holds ' || coalesce(in_stock::text, 'null'), '; ') into v_bad
  from public.provider_tests
  where coalesce(in_stock::text, 'null') <> split_part(test_name, ' -> ', 2);
  if v_bad is not null then raise exception 'FAIL: %', v_bad; end if;
  raise notice 'ok: only the EDGE rows that held the default changed';

  if exists (select 1 from public.provider_tests where updated_at <> '2026-12-30') then
    raise exception 'FAIL: a date moved';
  end if;
  raise notice 'ok: no date moved';

  insert into public.provider_tests (provider_id, test_name) values ('randox', 'new');
  if (select in_stock from public.provider_tests where test_name = 'new') is not null then
    raise exception 'FAIL: a new row claims stock nobody read';
  end if;
  raise notice 'ok: a new row holds null until a sync reads its stock';

  update public.provider_tests set test_name = 'renamed' where test_name = 'new';
  if exists (select 1 from pg_trigger where tgrelid = 'public.provider_tests'::regclass
             and not tgisinternal and tgenabled <> 'O') then
    raise exception 'FAIL: the date trigger stayed off';
  end if;
  raise notice 'ok: the date trigger is on again';
end $$;
SQL
echo "STOCK STATE SUITE: ALL PASSED"
