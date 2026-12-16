-- Restored verbatim from supabase_migrations.schema_migrations (version 20261214034442, name rls_aal_check_initplan_form).
-- md5 of the recorded statements: 37965214e95056511484f868e322fc0b
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- Rewrite ( SELECT (auth.jwt() ->> 'aal')) as (( SELECT auth.jwt()) ->> 'aal').
-- Same result, evaluated once per statement, and in the form the Supabase linter recognises.
do $$
declare
  r record;
  old_expr constant text := '( SELECT (auth.jwt() ->> ''aal''::text))';
  new_expr constant text := '(( SELECT auth.jwt() AS jwt) ->> ''aal''::text)';
  sql text;
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (position(old_expr in coalesce(qual, '')) > 0
           or position(old_expr in coalesce(with_check, '')) > 0)
  loop
    sql := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if r.qual is not null then
      sql := sql || format(' using (%s)', replace(r.qual, old_expr, new_expr));
    end if;
    if r.with_check is not null then
      sql := sql || format(' with check (%s)', replace(r.with_check, old_expr, new_expr));
    end if;
    execute sql;
  end loop;
end $$;
