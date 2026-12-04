-- Restored verbatim from supabase_migrations.schema_migrations (version 20261129011713, name biomarker_audit_20261127_27_drop_audit_tooling).
-- md5 of the recorded statements: 005404fd294bf31210254acd11535a76
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

do $$
declare k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'biomarker_lock_key' limit 1;
  if k is null or k = '' then raise exception 'Biomarker unlock key unavailable; aborting'; end if;
  perform set_config('app.biomarker_unlock', k, true);
end $$;
drop schema bioaudit cascade;
select set_config('app.biomarker_unlock', '', true);