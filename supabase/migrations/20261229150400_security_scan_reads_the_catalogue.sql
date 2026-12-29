-- The security scan can read what it checks.
--
-- What was wrong: security-scan-snapshot asked the REST API for pg_tables and
-- storage.buckets, which it does not serve. Both errors were ignored, so two of
-- its three checks never ran: a table without row security, or a file store made
-- public, would have shown as "no findings" every 15 minutes.
--
-- This function gives the scan the facts in one call: tables without row
-- security, tables with it but without a policy, functions that run with their
-- owner's rights and no fixed search_path, and public file stores. It returns
-- names only and only the service role may call it.
--
-- Live rows changed: none. On 29/12/2026 the live answer was: no table without
-- row security, no such function, one public store (provider-test-images, the
-- kit pictures shown on the site).
-- Undo: drop function public.security_scan_facts();
-- Tests: scripts/sql-tests/run-security-scan.sh
create or replace function public.security_scan_facts()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with tables as (
    select c.oid, c.relname::text as name, c.relrowsecurity as secured
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  )
  select jsonb_build_object(
    'tables', (select count(*) from tables),
    'tables_without_rls', coalesce((
      select jsonb_agg(t.name order by t.name) from tables t where not t.secured), '[]'),
    'tables_without_policies', coalesce((
      select jsonb_agg(t.name order by t.name) from tables t
      where t.secured and not exists (
        select 1 from pg_catalog.pg_policy p where p.polrelid = t.oid)), '[]'),
    'definer_functions_without_path', coalesce((
      select jsonb_agg(distinct p.proname::text)
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and p.prosecdef
        and not exists (
          select 1 from unnest(coalesce(p.proconfig, '{}')) setting
          where setting like 'search_path=%')), '[]'),
    'public_buckets', coalesce((
      select jsonb_agg(b.id order by b.id) from storage.buckets b where b.public), '[]')
  )
$$;
revoke all on function public.security_scan_facts() from public, anon, authenticated;
grant execute on function public.security_scan_facts() to service_role;
