-- Scenarios for run-cc-operations.sh. Raises on the first wrong answer.
create function public.check_that(p_ok boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'FAIL %', p_label; end if;
  raise notice 'ok: %', p_label;
end $$;
create function public.breaks(p_sql text, p_state text) returns boolean
language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return sqlstate = p_state;
end $$;
-- Everything that decides who may do what with a table, in one text.
create function public.access_of(p_table text) returns text
language sql as $$
  select concat_ws(' | ',
    c.relrowsecurity::text,
    (select string_agg(a.grantee::regrole::text || ':' || a.privilege_type, ','
              order by a.grantee::regrole::text || ':' || a.privilege_type)
       from aclexplode(c.relacl) a where a.grantee <> 0),
    (select string_agg(concat_ws(':', p.policyname, p.permissive, p.cmd, p.roles::text, p.qual, p.with_check), ',' order by p.policyname)
       from pg_policies p where p.schemaname = 'public' and p.tablename = p_table),
    (select count(*)::text from pg_index i where i.indrelid = c.oid),
    (select string_agg(pg_get_constraintdef(k.oid), ',' order by k.contype::text, pg_get_constraintdef(k.oid))
       from pg_constraint k where k.conrelid = c.oid and k.contype in ('p', 'f')))
  from pg_class c where c.oid = ('public.' || p_table)::regclass
$$;
create function public.parts() returns bigint language sql as $$
  select count(*) from pg_inherits i join pg_class c on c.oid = i.inhparent and c.relkind = 'p' $$;
-- The migration makes the partitions of the year it runs in and the next two,
-- so from 2027 on it has made some already. The scenarios name their own years:
-- they start from the partitions live had on 31/12/2026, whatever today is.
do $$
declare
  v_part regclass;
begin
  for v_part in
    select i.inhrelid::regclass from pg_inherits i
    join pg_class p on p.oid = i.inhparent and p.relkind = 'p'
    join pg_class c on c.oid = i.inhrelid and c.relkind = 'r'
    where right(c.relname, 4)::integer > 2028
  loop
    execute format('drop table %s', v_part);
  end loop;
end $$;
create temp table was as select public.parts() as n;

-- ── 1. Yearly partitions ───────────────────────────────────────────────────
select check_that((select n from was) = 16 and (select count(*) from private.ensure_yearly_partitions(2026)) = 0
  and public.parts() = (select n from was), 'in 2026 every partition to 2028 exists, so nothing is made');
select check_that(
  breaks($$insert into public.ai_operation_logs (note, created_at) values ('x', '2029-01-01 00:00:00+00')$$, '23514'),
  'without a partition a write for 2029 fails, which is the fault this closes');

create temp table made as select array_agg(m order by m) as names from private.ensure_yearly_partitions(2027) m;
select check_that(
  (select names from made) = array['ai_operation_logs_2029', 'funnel_events_2029', 'platform_metrics_2029', 'user_events_2029'],
  'in 2027 the missing year of each of the four tables is made and named');
insert into public.ai_operation_logs (note, created_at) values
  ('first moment', '2029-01-01 00:00:00+00'), ('last moment', '2029-12-31 23:59:59.999+00');
insert into public.funnel_events (note, created_at) values ('q', '2029-06-01');
insert into public.platform_metrics (note, recorded_at) values ('m', '2029-06-01');
insert into public.user_events (note, created_at) values ('u', '2029-06-01');
select check_that(
  (select count(*) from public.ai_operation_logs_2029) = 2
  and (select count(*) from public.funnel_events_2029) = 1
  and (select count(*) from public.platform_metrics_2029) = 1
  and (select count(*) from public.user_events_2029) = 1,
  'a write for that year succeeds in every table, from its first moment to its last');
select check_that(
  (select bool_and(access_of(t || '_2029') = access_of(t || '_2028') and access_of(t || '_2029') like '%__deny_all_api%')
     from unnest(array['ai_operation_logs', 'funnel_events', 'platform_metrics', 'user_events']) t),
  'the new partition has the security, policies, rights, indexes and keys of the one before it');
select check_that(
  not has_table_privilege('anon', 'public.user_events_2029', 'insert, update, delete, truncate'),
  'a visitor does not get the rights a new table is given by default');

select check_that((select count(*) from private.ensure_yearly_partitions(2027)) = 0, 'a second run makes nothing');
select check_that((select count(*) from private.ensure_yearly_partitions(2029)) = 8, 'a run that was missed for a year makes what is owed');

-- The boundary is midnight UTC whatever the session's time zone.
set timezone = 'Pacific/Auckland';
select check_that((select count(*) from private.ensure_yearly_partitions(2030)) = 4, 'another time zone makes the same partitions');
insert into public.user_events (note, created_at) values ('edge', '2032-12-31 23:59:59+00');
select check_that((select count(*) from public.user_events_2032 where note = 'edge') = 1, 'and splits them at midnight UTC');
reset timezone;

-- A table of that name that is no partition is said, not passed over.
create table public.user_events_2033 (id uuid);
select check_that(breaks('select private.ensure_yearly_partitions(2031)', 'P0001'), 'a stray table of that name is an error');
select check_that(to_regclass('public.ai_operation_logs_2033') is null, 'and nothing is half made');
select check_that(breaks('select private.ensure_yearly_partitions(null)', '22023'), 'no year is refused');
select check_that(
  not has_function_privilege('service_role', 'private.ensure_yearly_partitions(integer)', 'execute')
  and not has_function_privilege('authenticated', 'private.ensure_yearly_partitions(integer)', 'execute'),
  'only the owner may run it');
select check_that(
  (select count(*) = 1 and min(schedule) = '10 2 1 * *' and min(command) like '%run_logged_cleanup(''ensure_yearly_partitions''%'
     from cron.job where jobname = 'ensure-yearly-partitions-monthly'),
  'one monthly job runs it through the logged-job helper');

-- ── 2. The freeze the price syncs read ─────────────────────────────────────
set role service_role;
select check_that(public.price_syncs_frozen() = false, 'no row: the syncs run');
reset role;
insert into public.engine_freezes (path, reason) values ('something-else', 'a freeze of another path');
select check_that(public.price_syncs_frozen() = false, 'a freeze of another path stops no sync');
insert into public.engine_freezes (path, reason) values ('*', 'Wrong prices');
set role service_role;
select check_that(public.price_syncs_frozen() = true, 'an active freeze stops them');
reset role;
update public.engine_freezes set active = false where path = '*';
select check_that(public.price_syncs_frozen() = false, 'a released freeze lets them run');
select check_that(
  not has_function_privilege('anon', 'public.price_syncs_frozen()', 'execute')
  and not has_function_privilege('authenticated', 'public.price_syncs_frozen()', 'execute'),
  'a visitor cannot ask whether the syncs are frozen');

-- ── 3. The database logs each freeze and release ───────────────────────────
delete from public.engine_freezes where true;
delete from public.admin_activity_log where true;
create function public.logged() returns text language sql as $$
  select coalesce(string_agg(concat_ws('|', action, resource_type, resource_name, new_value ->> 'reason',
    right(admin_user_id::text, 1), success::text), ', ' order by created_at), '')
  from public.admin_activity_log
$$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000007', false);
-- The page's own write, and the same write again.
insert into public.engine_freezes (path, reason) values ('*', 'Wrong prices')
  on conflict (path) do update set reason = excluded.reason, active = true;
insert into public.engine_freezes (path, reason) values ('*', 'Wrong prices')
  on conflict (path) do update set reason = excluded.reason, active = true;
select check_that(logged() = 'emergency_freeze|clinical_safety|Price syncs|Wrong prices|7|true',
  'a freeze leaves one row, with its admin and its reason');
update public.engine_freezes set active = false, unfreeze_reason = 'Prices fixed' where path = '*' and active;
update public.engine_freezes set active = false where path = '*' and active;
select check_that(logged() like '%, emergency_unfreeze|clinical_safety|Price syncs|Prices fixed|7|true'
  and (select count(*) = 2 from public.admin_activity_log), 'a release leaves one row');
-- Words changed on a released row are no change of the freeze. The same reason
-- again is a new freeze, and a new reason while it holds is recorded.
update public.engine_freezes set reason = 'Reworded' where path = '*';
select check_that((select count(*) = 2 from public.admin_activity_log), 'a released freeze whose words change adds no row');
update public.engine_freezes set active = true where path = '*';
update public.engine_freezes set reason = 'Worse than thought' where path = '*';
select check_that(logged() like '%, emergency_freeze|clinical_safety|Price syncs|Reworded|7|true, emergency_freeze|clinical_safety|Price syncs|Worse than thought|7|true',
  'a second freeze, and a new reason for it, leave a row each');
delete from public.admin_activity_log where resource_name = 'Price syncs' and new_value ->> 'reason' in ('Reworded', 'Worse than thought');
alter table public.engine_freezes disable trigger engine_freezes_log_change;
update public.engine_freezes set active = false where path = '*';
alter table public.engine_freezes enable trigger engine_freezes_log_change;
select set_config('request.jwt.claim.sub', '', false);
update public.engine_freezes set active = true, reason = 'Set in the SQL editor' where path = '*';
delete from public.engine_freezes where path = '*';
select check_that((select count(*) = 4 and count(*) filter (where admin_user_id is null) = 2
  and max(action) filter (where new_value ->> 'reason' is null) = 'emergency_unfreeze'
  from public.admin_activity_log), 'so do a freeze set outside the page and an active freeze deleted');

delete from public.admin_activity_log where true;
insert into public.engine_freezes (path, reason) values ('*', 'Wrong prices');
update public.engine_freezes set reason = 'Prices ten times too high' where path = '*';
select check_that((select array_agg(new_value ->> 'reason' order by created_at)
  = array['Wrong prices', 'Prices ten times too high'] from public.admin_activity_log),
  'a new reason for a freeze that holds leaves its own row');
delete from public.engine_freezes where path = '*';

-- The log cannot be written: the emergency stop still holds, a release waits.
alter table public.admin_activity_log add constraint closed check (false) not valid;
insert into public.engine_freezes (path, reason) values ('*', 'Wrong prices');
select check_that(public.price_syncs_frozen(), 'a fault in the log does not stop the emergency stop');
select check_that(breaks($q$update public.engine_freezes set active = false where path = '*'$q$, '23514')
  and public.price_syncs_frozen(), 'a release that cannot be logged does not happen');

do $$ begin raise notice 'ALL PASSED'; end $$;
