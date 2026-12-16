-- Duplicate master tests: REVIEW FILE. Not a migration, never run by the build.
-- Written 16/12/2026 against production as read that day. Review, then run the
-- whole file in one session (it is one transaction).
--
-- Deploy promote-provider-tests FIRST. The version before 16/12/2026 compared a
-- listing with 50 unordered masters of its category (general-health has 258),
-- so once the surplus copies are inactive it can miss the kept master and
-- insert a new copy on its next six-hourly run. The fixed job reads every
-- active master and reuses the listing's existing mapping or an exact name
-- before it ever creates one.
--
-- What production holds (16/12/2026, read-only queries):
--   24 test names held as 167 active tests_master rows: 143 surplus.
--   136 surplus rows were created 23 to 26 Aug 2026; 7 fall outside that window.
--   Only provider_test_mapping and test_results reference tests_master, and
--   test_results is empty.
--
-- What this file would do today:
--   mappings on the 136 in-window surplus masters ............ 137
--     deleted (same listing already mapped to the kept one) .. 130
--     re-pointed to the kept master ..........................   6
--     left in place and listed (step 5) ......................   1
--       Female Active Boost 39: lola-health / male-active-boost. The kept
--       master already has a lola-health mapping for a different listing, so
--       re-pointing would break UNIQUE (test_master_id, provider_id). This
--       listing looks mis-mapped (a male panel on a female master); decide
--       by hand.
--   masters set inactive ..................................... 136
--   active tests_master rows: 584 before, 448 after.
--
-- Not touched, for manual review (the 7 surplus rows outside the window):
--   Advanced Well Woman      womens-health   15/02/2026  0 mappings
--   Essential Health Check   general-health  31/05/2026  1 mapping
--   Female Hormones          womens-health   03/10/2025  1 mapping
--   Female Hormones          hormones        15/02/2026  2 mappings
--   Kidney Function          kidney-health   03/10/2025  1 mapping
--   Liver Function           liver           03/10/2025  1 mapping
--   Menopause Test           womens-health   15/02/2026  0 mappings
--   Step 6 lists them with their ids.
--
-- Undo: the backup tables hold every affected row as it was (see the end).

begin;

-- 1. The plan: one kept master per duplicated name, and the surplus masters.
--    Kept = the oldest master with a mapping linked by provider_test_uuid,
--    otherwise the oldest.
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

-- 2. Backups, before anything changes. Fails if they already exist, so the
--    file cannot be run twice over its own backup.
create table public.tests_master_dupes_backup_20261216 as
select t.* from public.tests_master t
where t.id in (select id from _dupe_masters);

create table public.provider_test_mapping_dupes_backup_20261216 as
select p.* from public.provider_test_mapping p
where p.test_master_id in (select id from _dupe_masters);

alter table public.tests_master_dupes_backup_20261216 enable row level security;
alter table public.provider_test_mapping_dupes_backup_20261216 enable row level security;
revoke all on public.tests_master_dupes_backup_20261216 from anon, authenticated;
revoke all on public.provider_test_mapping_dupes_backup_20261216 from anon, authenticated;

-- 3. Decide each mapping on an in-window surplus master.
--    "Same listing" = same provider and the same provider_test_uuid (when both
--    have one) or the same provider_test_id.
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
  -- The kept master has no mapping for this provider yet: the first mapping
  -- (linked first, then oldest) moves; copies of that same listing go.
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

-- Review before the changes: expected 130 / 6 / 1 on 16/12/2026.
select action, count(*) from _dupe_mapping_plan group by action order by action;

-- 4. Apply the mapping plan.
delete from public.provider_test_mapping p
using _dupe_mapping_plan pl
where pl.id = p.id
  and pl.action in ('delete_already_on_kept', 'delete_same_as_repointed');

update public.provider_test_mapping p
set test_master_id = pl.keep_id
from _dupe_mapping_plan pl
where pl.id = p.id and pl.action = 'repoint';

-- 5. Mappings left in place, for a decision by hand.
select pl.test_name, pl.provider_id, pl.provider_test_id, p.provider_test_name,
       p.test_master_id as surplus_master_id, pl.keep_id as kept_master_id
from _dupe_mapping_plan pl
join public.provider_test_mapping p on p.id = pl.id
where pl.action = 'leave_conflict';

-- 6. Surplus masters outside 23 to 27 Aug 2026: listed, never changed.
select d.test_name, d.category, d.created_at, d.id as surplus_master_id,
       d.keep_id as kept_master_id,
       (select count(*) from public.provider_test_mapping p
        where p.test_master_id = d.id) as mappings
from _dupe_masters d
where not d.is_kept and not d.in_window
order by d.test_name, d.created_at;

-- 7. Deactivate the in-window surplus masters. Expected: 136 rows.
update public.tests_master t
set is_active = false
from _dupe_masters d
where d.id = t.id and d.in_window and not d.is_kept;

-- 8. Check before committing: expected 448 active, and no name in the window
--    set still held twice by in-window rows.
select count(*) filter (where is_active) as active_masters,
       count(*) as all_masters
from public.tests_master;

commit;

-- Undo (run by hand if needed, in this order):
--   update public.tests_master t set is_active = b.is_active
--     from public.tests_master_dupes_backup_20261216 b where b.id = t.id;
--   update public.provider_test_mapping p set test_master_id = b.test_master_id
--     from public.provider_test_mapping_dupes_backup_20261216 b where b.id = p.id;
--   insert into public.provider_test_mapping
--     select b.* from public.provider_test_mapping_dupes_backup_20261216 b
--     where not exists (select 1 from public.provider_test_mapping p where p.id = b.id);
-- Drop the two backup tables once the result has held for a few sync cycles.
