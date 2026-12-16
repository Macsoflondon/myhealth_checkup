-- PARITY FILE: applied directly to production on the date in the version number.
-- This file records it so the repository matches the live database. It was not executed from here.
-- Count checks inside it reflect production at the time it ran.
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
