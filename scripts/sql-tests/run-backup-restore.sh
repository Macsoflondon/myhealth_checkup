#!/usr/bin/env bash
# Runs scripts/backup-restore-test.sh from capture to verdict between two
# throwaway databases: a good restore must pass, and each fault below must fail.
#
# Needs a disposable PostgreSQL 14+ server you can create databases on, and
# pg_dump of the same major version or newer:
#   PGHOST=/tmp PGPORT=5432 PGUSER=postgres bash scripts/sql-tests/run-backup-restore.sh
# Creates and drops backup_restore_source and backup_restore_target. Never
# point it at a real Supabase project.
set -euo pipefail
cd "$(dirname "$0")/../.."

SRC=backup_restore_source
DST=backup_restore_target
WORK="$(mktemp -d)"
drop() { psql -d postgres -qc "drop database if exists ${SRC}" -c "drop database if exists ${DST}" >/dev/null 2>&1 || true; }
trap 'drop; rm -rf "$WORK"' EXIT
drop
psql -d postgres -qc "create database ${SRC}"

psql -d "$SRC" -q -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ declare t text; begin
  foreach t in array array['user_profiles','user_roles','orders','test_results',
    'audit_logs','csp_reports','provider_tests','biomarkers_library'] loop
    execute format('create table public.%I (id int)', t);
    execute format('insert into public.%I select generate_series(1, 10)', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "read, own" on public.%I for select using (true)', t);
  end loop;
  foreach t in array array['has_role','is_current_user_admin','apply_audit_retention',
    'cleanup_old_rate_limits','handle_new_user_profile'] loop
    execute format('create function public.%I() returns int language sql as ''select 1''', t);
  end loop;
end $$;
-- Closed to everyone on purpose, as six production tables are.
create table public.deny_all (id int);
alter table public.deny_all enable row level security;
-- No canary: only the list of tables in the backup can miss it.
create table public.notes (id int, body text);
alter table public.notes enable row level security;
insert into public.notes values (1, 'one');
-- A policy for a role the restored project does not have. It is gone from the
-- source below, once it is in the backup.
do $$ begin create role backup_restore_gone nologin; exception when duplicate_object then null; end $$;
SQL

pg_dump -d "$SRC" --no-owner --no-privileges | gzip > "$WORK/good.sql.gz"
psql -d "$SRC" -qc 'create policy "gone" on public.orders for select to backup_restore_gone using (true)'
pg_dump -d "$SRC" -Fc -f "$WORK/good.dump"
psql -d "$SRC" -qc 'drop policy "gone" on public.orders' -c "drop role backup_restore_gone"
head -c "$(($(stat -c %s "$WORK/good.dump") * 3 / 4))" "$WORK/good.dump" > "$WORK/cut.dump"
export EVIDENCE_ROOT="$WORK/evidence" BACKUP_FILE="$WORK/good.sql.gz"
# No alert may leave this test.
unset ALERT_SERVICE_KEY
export ALERT_URL=http://127.0.0.1:9/
export SOURCE_DB_URL="dbname=${SRC}" RESTORE_DB_URL="dbname=${DST}"

bash scripts/backup-restore-test.sh capture >/dev/null

# scenario <name> <PASS|FAIL> <what the report must hold> [sql run at the end of the restore]
#   [archive to restore instead of the sql file] [sql run in the new database first]
#   [words the restore log must hold]
scenario() {
  local name="$1" want="$2" holds="$3" fault="${4:-}" archive="${5:-}" first="${6:-}" says="${7:-}" report out
  psql -d postgres -qc "drop database if exists ${DST}" -c "create database ${DST}" 2>/dev/null
  if [ -n "$first" ]; then psql -d "$DST" -q -v ON_ERROR_STOP=1 -c "$first"; fi
  { gunzip -c "$WORK/good.sql.gz"; echo "$fault"; } | gzip > "$WORK/restore.sql.gz"
  out=$(BACKUP_FILE="${archive:-$WORK/restore.sql.gz}" bash scripts/backup-restore-test.sh run 2>&1) || true
  report=$(find "$EVIDENCE_ROOT" -name 'restore-test-*.json')
  if [ -z "$report" ] || ! WANT="$want" HOLDS="$holds" python3 - "$report" <<'PY'
import json, os, sys
report = json.load(open(sys.argv[1]))
assert report["result"] == os.environ["WANT"], report["result"]
rls = report["rls"]
scope = {**report, **rls}
for pair in os.environ["HOLDS"].split(";"):
    key, value = pair.split("=")
    assert str(scope[key]) == value, (key, scope[key], value)
PY
  then
    echo "FAIL: ${name}"; echo "$out"; exit 1
  fi
  if [ -n "$says" ] && ! grep -qF "$says" "$(dirname "$report")/restore.log"; then
    echo "FAIL: ${name}: the log does not hold \"${says}\""; exit 1
  fi
  rm -f "$report"
  echo "ok: ${name}"
}

scenario "a good restore passes, with the closed table listed" PASS \
  "tables_total=10;tables_without_rls=0;tables_rls_on_no_policy=2;failing_tables=;deny_all_tables=deny_all,notes;tables_not_counted=;restore_finished=True;tables_lost=;log_lines_of_lost_data=0"
scenario "a table with row security off fails" FAIL \
  "tables_without_rls=1;failing_tables=orders" "alter table public.orders disable row level security;"
scenario "a missing table fails" FAIL \
  "tables_not_counted=test_results" "drop table public.test_results;"
scenario "missing rows fail" FAIL \
  "tables_without_rls=0;tables_not_counted=" "delete from public.user_roles where id > 5;"
scenario "a missing function fails" FAIL \
  "missing_functions=['has_role']" "drop function public.has_role();"

# The archive format, which pg_restore reads. Its harmless errors say "could not" too.
scenario "an archive whose policy names a missing role passes" PASS \
  "tables_total=10;restore_finished=True;tables_lost=;log_lines_of_lost_data=0" "" "$WORK/good.dump" "" \
  "could not execute query: ERROR:  role \"backup_restore_gone\" does not exist"
REFUSE="create function refuse() returns event_trigger language plpgsql as \$f\$ begin
  if exists (select 1 from pg_event_trigger_ddl_commands() where object_identity = 'public.notes')
  then raise exception 'no notes here'; end if; end \$f\$;
  create event trigger refuse on ddl_command_end when tag in ('CREATE TABLE') execute function refuse();"
scenario "an archive that loses a table fails" FAIL \
  "restore_finished=True;tables_lost=notes;tables_not_counted=" "" "$WORK/good.dump" "$REFUSE" "could not execute query"
scenario "so does a sql file that loses a table" FAIL "tables_lost=notes;tables_not_counted=" "" "" "$REFUSE"
scenario "an archive cut short fails" FAIL "restore_finished=False" "" "$WORK/cut.dump"
scenario "rows a sql file could not load fail" FAIL "log_lines_of_lost_data=1;tables_lost=" \
  $'copy public.notes (id, body) from stdin;\nx\ttwo\n\\.'
printf 'not gzip' > "$WORK/broken.sql.gz"
scenario "a sql file that cannot be read fails" FAIL "restore_finished=False" "" "$WORK/broken.sql.gz"

psql -d "$SRC" -qc "drop table public.orders"
if bash scripts/backup-restore-test.sh capture >/dev/null 2>&1; then
  echo "FAIL: capture accepted a source table it could not count"; exit 1
fi
echo "ok: capture refuses a source table it cannot count"
echo "ALL PASSED"
