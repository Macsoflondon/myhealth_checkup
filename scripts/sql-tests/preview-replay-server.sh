#!/usr/bin/env bash
# Makes the PostgreSQL 17 that run-preview-replay.sh runs, out of the packages of
# apt.postgresql.org (postgresql-17, postgresql-17-cron, postgresql-17-pgvector), and
# prints its bin folder. GitHub's machines have no nix: preview-replay.nix is the other way.
#
# It copies the installed server and adds the extensions to the copy, so nothing on the
# machine changes. pg_net and Vault are the same stand-ins as with nix, so nothing here can
# send a request. The last five are made by one migration and used by none, so for them an
# empty extension is enough.
#   bash scripts/sql-tests/preview-replay-server.sh <where to put it> [where apt installed, default /]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TO="$1" FROM="${2:-/}"
for part in lib share; do
  mkdir -p "${TO}/usr/${part}/postgresql"
  cp -r "${FROM%/}/usr/${part}/postgresql/17" "${TO}/usr/${part}/postgresql/17"
done
EXT="${TO}/usr/share/postgresql/17/extension"
for real in pg_cron vector; do
  [ -f "${EXT}/${real}.control" ] || { echo "FAIL: the ${real} extension is not installed" >&2; exit 1; }
done
# stand_in <name> <version> <file with its SQL> [a line for the control file]
stand_in() {
  printf "comment='stand-in'\ndefault_version='%s'\nrelocatable=false\n%s" "$2" "${4:-}" > "${EXT}/$1.control"
  cp "$3" "${EXT}/$1--$2.sql"
}
stand_in pg_net 0.20.3 "${HERE}/preview-replay-net.sql"
stand_in supabase_vault 0.3.1 "${HERE}/preview-replay-vault.sql" "schema=vault"
for unused in index_advisor hypopg pgmq pgroonga pgsodium; do
  stand_in "${unused}" 0.0.0 /dev/null
done
echo "${TO}/usr/lib/postgresql/17/bin"
