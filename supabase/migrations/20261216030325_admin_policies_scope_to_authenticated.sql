-- Restored from supabase_migrations.schema_migrations (version 20261216030325, name admin_policies_scope_to_authenticated).
-- md5 of the recorded statements: 619813bf73b55a13eb0508c47a535c00
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.
--
-- Replay adaptation (2026-12-28): biomarker_category_map sits under the biomarker lock,
-- so on a fresh database the loop below stopped here on its admin policy. In production
-- that policy had already been replaced on 14 Dec 2026, outside any migration, by three
-- admin policies for authenticated users. The first block makes the same replacement,
-- unlocking with the database's own key from its own Vault and locking again. It does
-- nothing where the old policy is absent, as in production. The loop is unchanged.

do $replay$
declare
  k text;
begin
  if not exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'biomarker_category_map'
       and policyname = 'biomarker_category_map_admin_write'
  ) then
    return;
  end if;

  select decrypted_secret into k
    from vault.decrypted_secrets where name = 'biomarker_lock_key' limit 1;
  if k is null or k = '' then
    raise exception 'Biomarker unlock key not found in Vault. Nothing was changed.';
  end if;
  perform set_config('app.biomarker_unlock', k, true);

  drop policy biomarker_category_map_admin_write on public.biomarker_category_map;
  create policy biomarker_category_map_admin_insert on public.biomarker_category_map
    for insert to authenticated
    with check ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
  create policy biomarker_category_map_admin_update on public.biomarker_category_map
    for update to authenticated
    using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)))
    with check ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
  create policy biomarker_category_map_admin_delete on public.biomarker_category_map
    for delete to authenticated
    using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

  perform set_config('app.biomarker_unlock', '', true);
end $replay$;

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
