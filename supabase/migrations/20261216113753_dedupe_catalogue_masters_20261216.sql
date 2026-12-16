-- Restored from supabase_migrations.schema_migrations (version 20261216113753, name dedupe_catalogue_masters_20261216).
-- md5 of the recorded statements: d465bfd60d39e3b2d58d89b615f2a3e8
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.
--
-- Replay adaptation (2026-12-16): two checks raised an exception unless production's
-- catalogue held exactly the reviewed duplicates (130 mappings to delete, 6 to
-- re-point, 136 surplus masters, 452 active masters afterwards). A database built from
-- this repository holds other catalogue data, so the first check stopped the build.
-- Both checks now report a notice instead. The clean-up matches only the rows that
-- exist. Production ran the original checks, and they passed.

-- Duplicate catalogue masters: clean-up approved by the owner on 16 Dec 2026.
-- Source: docs/duplicate-masters-review.sql (Lovable), re-checked against
-- production at 04:10 UTC on 16 Dec 2026, after the repair of the 03:31 run:
--   24 duplicated names held by 167 active masters.
--   130 mappings deleted (same listing already on the kept master).
--   6 mappings re-pointed to the kept master. 0 left for review.
--   136 surplus masters created 23 to 27 Aug 2026 set inactive.
--   Active masters 588 before, 452 after.
-- 7 surplus masters outside that window are not touched.
-- Backups and the decision list go to the private schema, out of the API.
-- Undo is at the end of this file.

create temporary table _dupe_masters on commit drop as
with dup as (
  select test_name from public.tests_master
  where is_active group by test_name having count(*) > 1
), m as (
  select t.id, t.test_name, t.category, t.created_at,
         exists (select 1 from public.provider_test_mapping p
                 where p.test_master_id = t.id
                   and p.provider_test_uuid is not null) as linked
  from public.tests_master t join dup using (test_name)
  where t.is_active
), k as (
  select distinct on (test_name) test_name, id as keep_id
  from m order by test_name, linked desc, created_at, id
)
select m.id, m.test_name, m.category, m.created_at, k.keep_id,
       m.id = k.keep_id as is_kept,
       m.id <> k.keep_id
         and m.created_at >= timestamptz '2026-08-23 00:00:00+00'
         and m.created_at <  timestamptz '2026-08-28 00:00:00+00' as in_window
from m join k using (test_name);

create table private.tests_master_dupes_backup_20261216 as
select t.* from public.tests_master t
where t.id in (select id from _dupe_masters);

create table private.provider_test_mapping_dupes_backup_20261216 as
select p.* from public.provider_test_mapping p
where p.test_master_id in (select id from _dupe_masters);

create temporary table _dupe_mapping_plan on commit drop as
with sm as (
  select p.id, p.provider_id, p.provider_test_id, p.provider_test_uuid,
         p.created_at, d.keep_id, d.test_name
  from public.provider_test_mapping p
  join _dupe_masters d on d.id = p.test_master_id
  where d.in_window
), c as (
  select sm.*,
         exists (select 1 from public.provider_test_mapping q
                 where q.test_master_id = sm.keep_id
                   and q.provider_id = sm.provider_id
                   and ((q.provider_test_uuid is not null
                         and q.provider_test_uuid = sm.provider_test_uuid)
                        or q.provider_test_id = sm.provider_test_id)) as same_on_kept,
         exists (select 1 from public.provider_test_mapping q
                 where q.test_master_id = sm.keep_id
                   and q.provider_id = sm.provider_id) as provider_on_kept
  from sm
), r as (
  select c.*,
         row_number() over w as rn,
         first_value(provider_test_id) over w as first_ptid,
         first_value(provider_test_uuid) over w as first_uuid
  from c
  where not same_on_kept and not provider_on_kept
  window w as (partition by keep_id, provider_id
               order by (provider_test_uuid is not null) desc, created_at, id)
)
select id, keep_id, test_name, provider_id, provider_test_id,
       'delete_already_on_kept'::text as action
from c where same_on_kept
union all
select id, keep_id, test_name, provider_id, provider_test_id, 'leave_conflict'
from c where not same_on_kept and provider_on_kept
union all
select id, keep_id, test_name, provider_id, provider_test_id,
       case
         when rn = 1 then 'repoint'
         when provider_test_id = first_ptid
              or (provider_test_uuid is not null and provider_test_uuid = first_uuid)
           then 'delete_same_as_repointed'
         else 'leave_conflict'
       end
from r;

create table private.tests_master_dupes_plan_20261216 as
select * from _dupe_mapping_plan;

alter table private.tests_master_dupes_backup_20261216 enable row level security;
alter table private.provider_test_mapping_dupes_backup_20261216 enable row level security;
alter table private.tests_master_dupes_plan_20261216 enable row level security;
revoke all on private.tests_master_dupes_backup_20261216 from public, anon, authenticated;
revoke all on private.provider_test_mapping_dupes_backup_20261216 from public, anon, authenticated;
revoke all on private.tests_master_dupes_plan_20261216 from public, anon, authenticated;

comment on table private.tests_master_dupes_backup_20261216 is
  'Backup of the duplicated tests_master rows before the 16 Dec 2026 clean-up. Drop once the result has held for a few sync cycles.';
comment on table private.provider_test_mapping_dupes_backup_20261216 is
  'Backup of the mappings on duplicated masters before the 16 Dec 2026 clean-up. Drop once the result has held for a few sync cycles.';
comment on table private.tests_master_dupes_plan_20261216 is
  'Decision per mapping in the 16 Dec 2026 duplicate master clean-up.';

do $$
declare v_del int; v_rep int; v_left int; v_other int; v_surplus int;
begin
  select count(*) filter (where action = 'delete_already_on_kept'),
         count(*) filter (where action = 'repoint'),
         count(*) filter (where action = 'leave_conflict'),
         count(*) filter (where action not in ('delete_already_on_kept', 'repoint', 'leave_conflict'))
    into v_del, v_rep, v_left, v_other
  from _dupe_mapping_plan;
  select count(*) into v_surplus from _dupe_masters where in_window and not is_kept;
  if (v_del, v_rep, v_left, v_other, v_surplus) is distinct from (130, 6, 0, 0, 136) then
    raise notice 'Replay: plan differs from the reviewed one: delete %, repoint %, left %, other %, surplus %.',
      v_del, v_rep, v_left, v_other, v_surplus;
  end if;
end $$;

delete from public.provider_test_mapping p
using _dupe_mapping_plan pl
where pl.id = p.id
  and pl.action in ('delete_already_on_kept', 'delete_same_as_repointed');

update public.provider_test_mapping p
set test_master_id = pl.keep_id
from _dupe_mapping_plan pl
where pl.id = p.id and pl.action = 'repoint';

update public.tests_master t
set is_active = false
from _dupe_masters d
where d.id = t.id and d.in_window and not d.is_kept;

do $$
declare v_active int; v_dupes int;
begin
  select count(*) into v_active from public.tests_master where is_active;
  select count(*) into v_dupes from (
    select t.test_name from public.tests_master t
    join _dupe_masters d on d.id = t.id
    where t.is_active and (d.in_window or d.is_kept)
    group by t.test_name having count(*) > 1) x;
  if v_active <> 452 or v_dupes <> 0 then
    raise notice 'Replay: % active masters (production expected 452), % names still duplicated in the window.', v_active, v_dupes;
  end if;
end $$;

-- Undo (by hand, in this order):
--   update public.tests_master t set is_active = b.is_active
--     from private.tests_master_dupes_backup_20261216 b where b.id = t.id;
--   update public.provider_test_mapping p set test_master_id = b.test_master_id
--     from private.provider_test_mapping_dupes_backup_20261216 b where b.id = p.id;
--   insert into public.provider_test_mapping
--     select b.* from private.provider_test_mapping_dupes_backup_20261216 b
--     where not exists (select 1 from public.provider_test_mapping p where p.id = b.id);
