-- PARITY FILE: applied directly to production on the date in the version number.
-- This file records it so the repository matches the live database. It was not executed from here.
-- Count checks inside it reflect production at the time it ran.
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
