# PostgreSQL 17 with the extensions the migrations create. pg_net, Vault and
# index_advisor are stand-ins, so nothing in this server can send a request.
let
  pkgs = import (builtins.getFlake "nixpkgs") { };
  fake = name: version: sql: extra: pkgs.runCommand "fake-${name}" { meta.license = pkgs.lib.licenses.free; } ''
    dir=$out/share/postgresql/extension
    mkdir -p $dir
    printf "comment='stand-in'\ndefault_version='${version}'\nrelocatable=false\n${extra}" > $dir/${name}.control
    cp ${pkgs.writeText "${name}.sql" sql} $dir/${name}--${version}.sql
  '';
in
pkgs.postgresql_17.withPackages (p: [
  p.pgvector p.pg_cron p.pgmq p.pgroonga p.hypopg p.pgsodium
  (fake "index_advisor" "0.2.0" "select 1;" "")
  (fake "pg_net" "0.20.3" (builtins.readFile ./preview-replay-net.sql) "")
  (fake "supabase_vault" "0.3.1" (builtins.readFile ./preview-replay-vault.sql) "schema=vault")
])
