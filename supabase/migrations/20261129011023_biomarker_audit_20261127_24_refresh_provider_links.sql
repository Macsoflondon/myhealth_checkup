-- Restored verbatim from supabase_migrations.schema_migrations (version 20261129011023, name biomarker_audit_20261127_24_refresh_provider_links).
-- md5 of the recorded statements: 04db103c8c5b32ced62c8fb2e84c4c91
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
select public.refresh_provider_test_biomarkers_impl();
select set_config('app.biomarker_unlock', '', true);