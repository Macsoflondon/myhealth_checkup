-- The tables split by year get next year's partition by themselves.
--
-- Why: ai_operation_logs, funnel_events, user_events and platform_metrics are
-- split by year and the last partition of each is 2028 (made by hand in
-- 20260630110630; read on the live database on 31/12/2026). A write for a year
-- with no partition fails, so from 01/01/2029 every AI call log and every quiz
-- event would have been lost.
--
-- What it adds:
--  1. private.ensure_yearly_partitions(year): for each of the four tables, makes
--     the partitions of that year and the next two when they are missing, and
--     answers with the names it made. Indexes, keys, defaults and foreign keys
--     come from the table itself. Row level security, policies and grants are
--     copied from the newest partition there is. It gives up after ten seconds
--     of waiting for a table, and the next run tries again.
--  2. The job ensure-yearly-partitions-monthly, on the 1st of each month at
--     02:10 UTC, through run_logged_cleanup, so each run leaves a cron_run_log
--     row and a failure is emailed.
--
-- Live data: no row changes. Run in 2026 it makes nothing, because 2026 to 2028
-- exist. Run in 2027 it makes the four empty 2029 partitions.
--
-- Undo:
--   select cron.unschedule('ensure-yearly-partitions-monthly');
--   drop function private.ensure_yearly_partitions(integer);
--   An empty partition it made can be dropped by name.
-- Tests: scripts/sql-tests/run-cc-operations.sh

create schema if not exists private;

create or replace function private.ensure_yearly_partitions(
  p_year integer default extract(year from now() at time zone 'utc')::integer)
returns setof text
language plpgsql
set search_path to ''
set lock_timeout to '10s'
as $function$
declare
  v_table text;
  v_parent regclass;
  v_newest regclass;
  v_name text;
  v_year integer;
  v_grant record;
  v_policy record;
begin
  if p_year is null or p_year not between 2000 and 9000 then
    raise exception 'Not a year: %', p_year using errcode = '22023';
  end if;
  foreach v_table in array array['ai_operation_logs', 'funnel_events', 'platform_metrics', 'user_events'] loop
    v_parent := to_regclass(format('public.%I', v_table));
    -- A database that has no such table has nothing to extend.
    continue when v_parent is null
      or not exists (select 1 from pg_catalog.pg_partitioned_table t where t.partrelid = v_parent);

    for v_year in p_year .. p_year + 2 loop
      v_name := format('%s_%s', v_table, v_year);
      if to_regclass(format('public.%I', v_name)) is not null then
        -- A table of that name that is not a part of this one would let the
        -- writes of that year fail while everything looks done.
        if not exists (select 1 from pg_catalog.pg_inherits i
                       where i.inhparent = v_parent and i.inhrelid = to_regclass(format('public.%I', v_name))) then
          raise exception 'public.% exists and is not a partition of public.%', v_name, v_table;
        end if;
        continue;
      end if;

      select i.inhrelid::regclass into v_newest
      from pg_catalog.pg_inherits i
      join pg_catalog.pg_class c on c.oid = i.inhrelid
      where i.inhparent = v_parent and c.relname ~ ('^' || v_table || '_\d{4}$')
      order by c.relname desc
      limit 1;
      if v_newest is null then
        raise exception 'public.% has no yearly partition to copy the access rules from', v_table;
      end if;

      execute format('create table public.%I partition of public.%I for values from (%L) to (%L)',
        v_name, v_table, format('%s-01-01 00:00:00+00', v_year), format('%s-01-01 00:00:00+00', v_year + 1));

      -- The access rules of the newest partition, and none of the defaults a
      -- new table is given.
      if (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = v_newest) then
        execute format('alter table public.%I enable row level security', v_name);
      end if;
      execute format('revoke all on public.%I from public', v_name);
      for v_grant in
        select distinct a.grantee::regrole::text as role
        from pg_catalog.pg_class c, lateral aclexplode(c.relacl) a
        where c.oid = to_regclass(format('public.%I', v_name)) and a.grantee <> 0 and a.grantee <> c.relowner
      loop
        execute format('revoke all on public.%I from %s', v_name, v_grant.role);
      end loop;
      for v_grant in
        select case when a.grantee = 0 then 'public' else a.grantee::regrole::text end as role,
               string_agg(a.privilege_type, ', ' order by a.privilege_type) as rights
        from pg_catalog.pg_class c, lateral aclexplode(c.relacl) a
        where c.oid = v_newest and a.grantee <> c.relowner
        group by 1
      loop
        execute format('grant %s on public.%I to %s', v_grant.rights, v_name, v_grant.role);
      end loop;
      for v_policy in
        select p.polname, p.polpermissive, p.polcmd,
               (select string_agg(case when r = 0 then 'public' else r::regrole::text end, ', ')
                from unnest(p.polroles) r) as roles,
               pg_get_expr(p.polqual, p.polrelid) as qual,
               pg_get_expr(p.polwithcheck, p.polrelid) as with_check
        from pg_catalog.pg_policy p
        where p.polrelid = v_newest
      loop
        execute format('create policy %I on public.%I as %s for %s to %s%s%s',
          v_policy.polname, v_name,
          case when v_policy.polpermissive then 'permissive' else 'restrictive' end,
          case v_policy.polcmd when 'r' then 'select' when 'a' then 'insert'
            when 'w' then 'update' when 'd' then 'delete' else 'all' end,
          v_policy.roles,
          coalesce(format(' using (%s)', v_policy.qual), ''),
          coalesce(format(' with check (%s)', v_policy.with_check), ''));
      end loop;
      return next v_name;
    end loop;
  end loop;
end;
$function$;

comment on function private.ensure_yearly_partitions(integer) is
  'Makes the missing yearly partitions of the given year and the next two, with the access rules of the newest one. Run monthly by ensure-yearly-partitions-monthly.';
revoke all on function private.ensure_yearly_partitions(integer) from public, anon, authenticated, service_role;

select private.ensure_yearly_partitions();

do $$
begin
  if to_regclass('cron.job') is null then return; end if;
  perform cron.schedule('ensure-yearly-partitions-monthly', '10 2 1 * *',
    $job$select public.run_logged_cleanup('ensure_yearly_partitions', 'select private.ensure_yearly_partitions()')$job$);
end $$;
