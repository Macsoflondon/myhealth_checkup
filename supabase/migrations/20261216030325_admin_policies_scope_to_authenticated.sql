-- Restored verbatim from supabase_migrations.schema_migrations (version 20261216030325, name admin_policies_scope_to_authenticated).
-- md5 of the recorded statements: 619813bf73b55a13eb0508c47a535c00
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- These admin-only policies applied to every role, signed-out visitors included.
-- Checking one for a visitor calls private.has_role, which visitors cannot reach, so the
-- visitor's query failed with "permission denied for schema private" instead of returning
-- no rows. Admins are always signed in, so scoping the policies to authenticated keeps
-- every admin rule identical and lets visitor queries return nothing cleanly.
-- clinical_loinc_mappings and clinical_snomed_mappings sit under the biomarker lock and
-- are changed separately.
do $$
declare
  r record;
begin
  for r in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and roles = '{public}'
      and (coalesce(qual, '') || coalesce(with_check, '')) ilike '%has_role%'
      and tablename not in ('clinical_loinc_mappings', 'clinical_snomed_mappings')
  loop
    execute format('alter policy %I on public.%I to authenticated', r.policyname, r.tablename);
  end loop;
end $$;
