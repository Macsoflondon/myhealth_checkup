-- APPLIED by the site owner on 16 Dec 2026 as part of the catalogue repair (6 mappings and 5 masters deleted). Do not run again.
-- Parity note: supabase/migrations/20261216050000_catalogue_repair_and_dedupe_parity.sql, section 3.
-- Written as a review file; it was never run from the repository.
--
-- promote-provider-tests regression of 16/12/2026, 03:31 UTC.
-- The run created 9 tests_master rows. A loose fuzzy match then put a second
-- listing of the same provider on five of them, and because a master holds
-- one mapping per provider (unique provider_id, test_master_id) the second
-- listing overwrote the first: masters named from the female listing, mapped
-- to the male one. A sixth master ("Cholesterol Blood Test") gained the
-- Clinilabs HDL-only listing.
--
-- This file, in one transaction:
--   1. backs up the 9 masters and all their mappings;
--   2. deletes each mapping whose listing name is not the master's name;
--   3. deletes the masters of that run left with no mapping.
-- Expected on the data as read on 16/12/2026 03:40 UTC:
--   9 masters and 10 mappings backed up; 6 mappings deleted; 5 masters
--   deleted; 4 masters and 4 mappings kept; active masters 593 -> 588.
-- The fixed job (deployed 16/12/2026) then gives each freed listing its own
-- master on its next run. Safe to apply before or after that run.
-- test_results is empty, so nothing else references these masters.

begin;

create temp table _reg_masters on commit drop as
select *
from public.tests_master
where created_at >= '2026-12-16 03:31:00+00'
  and created_at <  '2026-12-16 03:32:00+00';

do $$
declare n integer;
begin
  select count(*) into n from _reg_masters;
  if n <> 9 then
    raise exception 'expected 9 masters from the 03:31 run, found %', n;
  end if;
  if exists (
    select 1 from public.test_results r
    join _reg_masters m on m.id = r.test_master_id
  ) then
    raise exception 'test_results references one of these masters';
  end if;
end $$;

-- 1. Backups (private: RLS on, no grants to site roles).
create table public.tests_master_promote_backup_20261216 as
select * from _reg_masters;

create table public.provider_test_mapping_promote_backup_20261216 as
select pm.*
from public.provider_test_mapping pm
join _reg_masters m on m.id = pm.test_master_id;

alter table public.tests_master_promote_backup_20261216 enable row level security;
alter table public.provider_test_mapping_promote_backup_20261216 enable row level security;
revoke all on public.tests_master_promote_backup_20261216 from anon, authenticated;
revoke all on public.provider_test_mapping_promote_backup_20261216 from anon, authenticated;

-- 2. Wrong mappings: the mapped listing is missing, or is not the listing
--    the master is named after.
create temp table _reg_wrong on commit drop as
select pm.id, pm.provider_id, pm.provider_test_id,
       m.test_name as master_name, pt.test_name as listing_name
from public.provider_test_mapping pm
join _reg_masters m on m.id = pm.test_master_id
left join public.provider_tests pt on pt.id = pm.provider_test_uuid
where pt.id is null
   or lower(regexp_replace(btrim(pt.test_name), '[’‘'']', '', 'g'))
      <> lower(regexp_replace(btrim(m.test_name), '[’‘'']', '', 'g'));

-- What will be deleted (expect 6: five male sports listings, one HDL).
select 'mapping deleted' as step, provider_id, provider_test_id, listing_name, master_name
from _reg_wrong
order by master_name;

delete from public.provider_test_mapping pm
using _reg_wrong w
where pm.id = w.id;

-- 3. Masters of that run with no mapping left (expect the 5 female sports
--    masters).
select 'master deleted' as step, m.id, m.test_name, m.category
from _reg_masters m
where not exists (
  select 1 from public.provider_test_mapping pm where pm.test_master_id = m.id
)
order by m.test_name;

delete from public.tests_master t
using _reg_masters m
where t.id = m.id
  and not exists (
    select 1 from public.provider_test_mapping pm where pm.test_master_id = t.id
  );

-- What stays (expect 4 masters, one mapping each, names equal).
select 'kept' as step, t.test_name as master_name, pm.provider_id,
       pm.provider_test_id, pm.provider_test_name
from public.tests_master t
join _reg_masters m on m.id = t.id
left join public.provider_test_mapping pm on pm.test_master_id = t.id
order by t.test_name;

select count(*) filter (where is_active) as active_masters_after
from public.tests_master;

commit;

-- ---------------------------------------------------------------------------
-- READ ONLY, for review. The same run also rewrote mappings on OLDER masters
-- (393 of 622 mappings carry an updated_at inside that minute). Where two
-- listings of one provider matched the same master, the later one replaced
-- the earlier. The rows below are the rewritten mappings whose listing name
-- differs from the master's name. Many are harmless wording differences
-- ("Thyroid Function" / "Thyroid Function Blood Test"); some are wrong
-- (Free T4 on "Free T3 Blood Test", GI Monitor CA 19-9 on "OV Monitor
-- (CA 125)", Vitamin B12 on "Vitamin D", male listings on female masters).
-- No earlier copy of provider_test_mapping exists in the database, so which
-- of them changed in that minute can only be told from a database backup.
-- Nothing below changes data.
select pm.provider_id, t.test_name as master_name,
       pm.provider_test_name as mapped_listing, pm.provider_test_id,
       pm.created_at as mapping_created
from public.provider_test_mapping pm
join public.tests_master t on t.id = pm.test_master_id
where t.created_at < '2026-12-16 03:31:00+00'
  and pm.updated_at >= '2026-12-16 03:31:00+00'
  and pm.updated_at <  '2026-12-16 03:32:00+00'
  and lower(regexp_replace(pm.provider_test_name, '[’‘'']', '', 'g'))
      <> lower(regexp_replace(t.test_name, '[’‘'']', '', 'g'))
order by pm.provider_id, t.test_name;

-- ---------------------------------------------------------------------------
-- UNDO (after commit):
--   insert into public.tests_master
--     select * from public.tests_master_promote_backup_20261216 b
--     where not exists (select 1 from public.tests_master t where t.id = b.id);
--   insert into public.provider_test_mapping
--     select * from public.provider_test_mapping_promote_backup_20261216 b
--     where not exists (select 1 from public.provider_test_mapping p where p.id = b.id);
-- Drop the two backup tables once the result is confirmed.
