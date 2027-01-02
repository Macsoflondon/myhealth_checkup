-- Left-over grants: functions any visitor could call, and table rights no
-- session needs.
-- (Platform audit of 30/12/2026: DB-10.)
--
-- 1. Functions. On 30/12/2026 twelve functions in public and private were
--    executable by PUBLIC, so by a visitor.
--    - resolve_categories_for_text(text) runs every category alias, regular
--      expressions included, against the text it is given. Its only callers
--      are the triggers provider_tests_autoclassify() and
--      provider_tests_autoclassify_upd(), both SECURITY DEFINER and owned by
--      postgres, which need no grant. No view, policy, index or constraint
--      uses it, and nothing in src/ or supabase/functions/ calls it.
--    - mcp_run_status_class(text) and provider_test_product_path(text) are
--      text helpers. The first is used by mcp_platform_health_counts() (an
--      admin's own call: authenticated keeps its grant), the second by the
--      SECURITY DEFINER trigger block_excluded_provider_tests(). Nothing a
--      visitor can call uses either.
--    - Four are trigger functions. Postgres refuses a direct call to one, and
--      a trigger fires without the writer holding EXECUTE, so the grant did
--      nothing. It goes, as on protect_account_status().
--    - log_data_access_with_reason() lost it in 20270102132507.
--    - mcp_find_tests_by_biomarker, mcp_get_provider, mcp_list_categories and
--      mcp_list_providers stay as they are: they are the public MCP read
--      tools, and each also carries an explicit grant to anon.
--
-- 2. Tables. authenticated held TRUNCATE on 102 of 157 tables in public
--    (audit_retention_policy among them, after 20261206073000 took its other
--    write rights), TRIGGER and REFERENCES on 103 and MAINTAIN on 122. anon
--    held TRIGGER and REFERENCES on 97 and MAINTAIN on 103. TRUNCATE is not
--    subject to row level security. The Data API issues none of the four, and
--    no function that anon or authenticated may execute contains TRUNCATE,
--    REFRESH MATERIALIZED VIEW, LOCK TABLE, VACUUM, ANALYZE, REINDEX, CLUSTER,
--    CREATE TRIGGER or ALTER TABLE (the three functions that do are not
--    executable by either role). So no session can be using these rights, and
--    they are revoked. New tables stop getting them by default.
--    The locked biomarker objects are left exactly as they are: changing
--    anything about them needs the owner's key.
--
-- Not changed: anon holds SELECT on 31 tables where no policy admits a
-- visitor. Row level security is on for each, so a visitor reads no row.
-- Revoking it would turn an empty answer into an error for any page or view
-- that asks, for no gain.
--
-- Live data: none changed.
--
-- Undo:
--   grant execute on function public.resolve_categories_for_text(text) to public;
--   grant execute on function public.mcp_run_status_class(text), public.provider_test_product_path(text) to public;
--   grant execute on function public.categories_set_path(), public.os_plugin_settings_touch(),
--     public.validate_live_comparison_panel_rows(), private.tests_master_normalise_sample_type() to public;
--   grant truncate, references, trigger, maintain on all tables in schema public to authenticated;
--   grant references, trigger, maintain on all tables in schema public to anon;
--   alter default privileges for role postgres in schema public
--     grant truncate, references, trigger, maintain on tables to authenticated;
--   alter default privileges for role postgres in schema public
--     grant references, trigger, maintain on tables to anon;

-- 1. Functions ---------------------------------------------------------------

revoke execute on function public.resolve_categories_for_text(text) from public, anon, authenticated;
revoke execute on function public.mcp_run_status_class(text) from public, anon;
revoke execute on function public.provider_test_product_path(text) from public, anon;

revoke execute on function public.categories_set_path() from public, anon, authenticated;
revoke execute on function public.os_plugin_settings_touch() from public, anon, authenticated;
revoke execute on function public.validate_live_comparison_panel_rows() from public, anon, authenticated;
revoke execute on function private.tests_master_normalise_sample_type() from public, anon, authenticated;

-- 2. Tables ------------------------------------------------------------------

do $$
declare
  v_rights text := 'truncate, references, trigger';
  -- The names public.biomarker_ddl_guard() protects (20261009091920).
  v_locked constant text := '(biomarker_hub|provider_test_biomarkers|known_scrape_junk_labels|biomarker_category_map|clinical_loinc_mappings|clinical_snomed_mappings|biomarker_library_public|biomarkers_library|biomarker_data_quality|biomarker_guard|biomarker_ddl_guard|biomarker_lock_|refresh_provider_test_biomarkers)';
  v_table record;
begin
  -- MAINTAIN exists from PostgreSQL 17, which production runs.
  if current_setting('server_version_num')::integer >= 170000 then
    v_rights := v_rights || ', maintain';
  end if;

  for v_table in
    select c.oid::regclass as name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and c.relname !~ v_locked
    order by c.relname
  loop
    execute format('revoke %s on %s from anon, authenticated', v_rights, v_table.name);
  end loop;

  -- Migrations run as postgres, so its defaults are the ones new tables take.
  if exists (select 1 from pg_roles where rolname = 'postgres') then
    execute format(
      'alter default privileges for role postgres in schema public revoke %s on tables from anon, authenticated',
      v_rights);
  end if;
end $$;
