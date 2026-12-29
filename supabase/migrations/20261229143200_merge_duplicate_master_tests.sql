-- Duplicate master tests, merged by marking (29/12/2026).
--
-- 26 names were held by more than one active tests_master row (59 rows): the same words, with or
-- without "Blood Test". 29 of them add nothing: no test on them is listed any more, or the kept master
-- holds the same test. Each pair below was checked by hand. Four masters with the same words stay
-- apart because they hold two different tests of one provider, or one marker against a panel.
--
-- For each pair: a mapping of a listed test moves to the kept master; a mapping the kept master
-- already has for that test is marked discontinued, unless it carries fee or sample details the
-- catalogue view reads; then the surplus master is switched off. Nothing is deleted. No page reads
-- these two tables, and the view keeps the same fee and sample details for every listed test.
--
-- 62 masters left active also carried a category from before the category pages existed.
--
-- Pairs that no longer fit (either master gone or already switched off) are passed over, so the
-- file is safe to run twice and does nothing on an empty copy. Undo:
--   update public.provider_test_mapping m set test_master_id = b.old_master_id, availability_status = b.old_availability
--     from private.duplicate_master_mappings_20261229 b where b.mapping_id = m.id;
--   update public.tests_master t set is_active = true
--     from private.duplicate_masters_20261229 b where b.surplus_id = t.id;
--   update public.tests_master t set category = b.old_category
--     from private.master_categories_20261229 b where b.master_id = t.id;

create table if not exists private.duplicate_masters_20261229 (
  surplus_id uuid primary key,
  kept_id uuid not null,
  surplus_name text not null,
  kept_name text not null
);
create table if not exists private.duplicate_master_mappings_20261229 (
  mapping_id uuid primary key,
  old_master_id uuid not null,
  old_availability text
);
create table if not exists private.master_categories_20261229 (
  master_id uuid primary key,
  old_category text not null
);
comment on table private.duplicate_masters_20261229 is
  'Masters switched off on 29/12/2026 and the master that replaced each. Drop once the result has held for a few weeks.';
comment on table private.duplicate_master_mappings_20261229 is
  'Mappings changed on 29/12/2026, as they were. Drop with duplicate_masters_20261229.';
comment on table private.master_categories_20261229 is
  'Master categories replaced on 29/12/2026, as they were. Drop with duplicate_masters_20261229.';
alter table private.duplicate_masters_20261229 enable row level security;
alter table private.duplicate_master_mappings_20261229 enable row level security;
alter table private.master_categories_20261229 enable row level security;
revoke all on private.duplicate_masters_20261229, private.duplicate_master_mappings_20261229,
  private.master_categories_20261229 from public, anon, authenticated;

create temporary table _pairs on commit drop as
select v.surplus_id::uuid, v.kept_id::uuid, v.surplus_name, v.kept_name
from (values
  ('66eb5f21-638e-4c60-b3a3-f114b308aed2', '17f87456-db8c-40e7-a270-87a119aaf979', 'Testosterone Blood Test', 'Testosterone'),
  ('dc5e54f0-8cbc-465a-9f00-63fc56649227', '17f87456-db8c-40e7-a270-87a119aaf979', 'Testosterone Test', 'Testosterone'),
  ('20380e07-5957-4663-abba-a16fb8033c06', 'a9aa5c99-19f9-4b8c-a16c-5be276d0df23', 'Iron Status', 'Iron Status Blood Test'),
  ('88d2cc66-7d1f-4ccc-9163-baee5e27dc6f', '3161dc2a-f8ab-4328-91bd-2b3d544391b0', 'Menopause Test', 'Menopause Blood Test'),
  ('e7465792-36ec-4afb-95af-78c017423b7d', '4774c246-3d1c-4db9-91c3-6f4a33ceff69', 'Ultimate Performance Blood Test', 'Ultimate Performance'),
  ('85dbe6f3-8e69-4f2d-9aec-f92eb11cf7b8', '8768218f-3cd7-4fd4-b91d-f19b835de1d4', 'Female Hormones', 'Female Hormones'),
  ('3c7b7adf-ec13-4231-aeba-ffa3b82268f8', '8768218f-3cd7-4fd4-b91d-f19b835de1d4', 'Female Hormones', 'Female Hormones'),
  ('03182376-515a-47af-8a9c-9631ad1ea6f1', 'a9f556dd-425f-4de9-bd4e-a212e480fe15', 'Essential Health Check', 'Essential Health Check'),
  ('877a5464-8ee4-412a-852f-3278117b597b', 'af73e50d-183f-46f0-81d3-505128518ad8', 'PCOS Test', 'PCOS'),
  ('7babf561-2fb3-4d9e-b4d5-b308b8412767', 'cd962177-bf30-4487-a049-ac4cdaf895d7', 'Kidney Function', 'Kidney Function'),
  ('5077755a-1b3b-480e-ad8c-c3ba4ce534db', 'd04831b1-a032-4224-b2ab-68d3770ec993', 'Liver Function Blood Test', 'Liver Function'),
  ('85e0a899-6d91-4d45-8325-6978bd8d2363', 'd04831b1-a032-4224-b2ab-68d3770ec993', 'Liver Function', 'Liver Function'),
  ('0c4b5a7a-9b2a-489e-98de-ba7e5f632804', 'c9a2e9d5-cf28-4362-a3b7-84f689e262e4', 'Anaemia Test', 'Anaemia Blood Test'),
  ('10ef9c36-9cd5-42e5-8467-c3cd3612ef8a', '16db6c46-bb20-4a2a-8e37-66d8bf54b731', 'Iron Test', 'Iron Blood Test'),
  ('18fdbe33-3768-4d44-8e1f-a981e2c515cc', '16e169c2-7753-465e-a618-d8cb3f0f15ad', 'Tiredness & Fatigue', 'Tiredness and Fatigue Blood Test'),
  ('c9d5fcac-7131-4ba2-8a4b-e7ad3a5a9c30', '5157a9c0-9a18-4b15-b6e9-afe0adca732c', 'Diabetes (HbA1c) Blood Test', 'HbA1c Diabetes'),
  ('560de0b1-e9aa-455d-8dcd-ec5f51ef1c3b', '3e2d737b-16dc-4cb7-b2ca-9a3ab19ffd5f', 'Weight Loss Test', 'Weight Loss Blood Test'),
  ('64607f60-19a3-4c5e-9734-53b7cc3d21b2', '5bdb79fa-da71-4926-8121-5b061da1d898', 'Advanced Well Woman', 'Advanced Well Woman Blood Test'),
  ('0f26998c-5c40-4822-8507-198ce3231577', '5bdb79fa-da71-4926-8121-5b061da1d898', 'Advanced Well Woman', 'Advanced Well Woman Blood Test'),
  ('1fa75e9d-fdfe-41d8-9040-574f24ac7d34', '9795fa6b-bdd3-4070-aec2-131b93cabccd', 'Advanced Well Man Blood Test', 'Advanced Well Man'),
  ('a42401a4-8aac-4967-a0f2-fb5e70b0cafe', 'c799f846-56ac-4d39-9dcd-6f4fc41d4f24', 'HIV Test', 'HIV Blood Test'),
  ('388dbe9b-14ed-4ef3-a654-57490640030f', 'f0047c07-24ee-46f9-be2e-dd5c6118c182', 'Prolactin Test', 'Prolactin Blood Test'),
  ('41ba0d4c-b402-4625-b32b-d58ce835485e', 'b66d3ef7-f3bf-4c8d-8d72-9166989a5623', 'Folate Test', 'Folate Blood Test'),
  ('897a2a5a-47a5-4785-b870-b82d49a39844', '6f1ef884-6881-44af-839f-2b57e4bc9d96', 'Ferritin Test', 'Ferritin Blood Test'),
  ('9a986cc9-b9c5-4db6-b648-5ac3924da6e1', '6853ea75-96b6-41b0-9a11-ee8425e0ed1f', 'Progesterone Test', 'Progesterone Blood Test'),
  ('9f9fff2e-0027-49e3-8af4-6387ecaea078', '96a02e7e-9dca-4532-afb8-a45bb9096797', 'TSH Test', 'TSH Blood Test'),
  ('73f5d284-2ef0-4999-bfe5-dadf0bda65c1', 'ac1d77fb-7aad-4e90-8357-65b3ac702f49', 'PSA (Prostate Specific Antigen) Blood Test', 'Prostate Specific Antigen (PSA) Blood Test'),
  ('b005e1ad-01b3-4483-b063-09a90db2db37', 'ac1d77fb-7aad-4e90-8357-65b3ac702f49', 'Prostate Specific Antigen (PSA) Test', 'Prostate Specific Antigen (PSA) Blood Test'),
  ('85cc8668-9a0f-4e39-bd26-9567edd5c604', 'c3e5c2df-04fe-401e-ac83-8ca95cadd0ac', 'Allergy Complete', 'Complete Allergy Blood Test')
) as v (surplus_id, kept_id, surplus_name, kept_name)
join public.tests_master s on s.id = v.surplus_id::uuid and s.is_active
join public.tests_master k on k.id = v.kept_id::uuid and k.is_active;

-- Mappings of listed tests on a surplus master, and what the kept master holds for that provider.
create temporary table _live on commit drop as
select m.id as mapping_id, m.provider_id, m.test_master_id, m.availability_status, p.kept_id,
  held.id is not null as held,
  coalesce(held.provider_test_uuid = t.id or held.provider_test_id = t.provider_test_id, false)
    as same_test,
  coalesce(m.sample_type, m.collection_method, m.collection_fee_type, m.clinical_review_type) is not null
    or m.collection_fee_amount is not null or m.clinical_review_fee is not null as has_details,
  row_number() over (partition by p.kept_id, m.provider_id order by m.created_at, m.id) as place
from _pairs p
join public.provider_test_mapping m on m.test_master_id = p.surplus_id
  and m.availability_status = 'available'
join public.provider_tests t on t.is_active and t.provider_id = m.provider_id
  and (t.id = m.provider_test_uuid
    or (m.provider_test_uuid is null and t.provider_test_id = m.provider_test_id))
left join public.provider_test_mapping held
  on held.test_master_id = p.kept_id and held.provider_id = m.provider_id;

insert into private.duplicate_master_mappings_20261229 (mapping_id, old_master_id, old_availability)
select mapping_id, test_master_id, availability_status from _live
where (not held and place = 1) or (same_test and not has_details)
on conflict (mapping_id) do nothing;

update public.provider_test_mapping m
set test_master_id = l.kept_id
from _live l
where l.mapping_id = m.id and not l.held and l.place = 1;

update public.provider_test_mapping m
set availability_status = 'discontinued'
from _live l
where l.mapping_id = m.id and l.same_test and not l.has_details;

-- Switched off only when no listed test still depends on it.
with surplus as (
  select p.* from _pairs p
  where not exists (
    select 1 from _live l
    where l.test_master_id = p.surplus_id
      and not ((not l.held and l.place = 1) or (l.same_test and not l.has_details)))
), logged as (
  insert into private.duplicate_masters_20261229 (surplus_id, kept_id, surplus_name, kept_name)
  select surplus_id, kept_id, surplus_name, kept_name from surplus
  on conflict (surplus_id) do nothing
)
update public.tests_master t
set is_active = false
from surplus s
where s.surplus_id = t.id;

-- Categories from before the category pages. promote-provider-tests keeps the rest in step with
-- the page of each master's tests.
create temporary table _old_category on commit drop as
select t.id, t.category as old_category, v.new_category
from (values
  ('heart-health', 'heart'), ('gut-health', 'gut'), ('sports-fitness', 'sports-performance'),
  ('antibody', 'general-health'), ('Wellness', 'general-health'), ('Inflammation', 'general-health'),
  ('Haematology', 'general-health'), ('Bone Health', 'general-health'), ('Hair Loss', 'general-health'),
  ('Immunology', 'general-health'), ('Weight Management', 'general-health')
) as v (old_category, new_category)
join public.tests_master t on t.category = v.old_category and t.is_active;
insert into private.master_categories_20261229 (master_id, old_category)
select id, old_category from _old_category on conflict (master_id) do nothing;
update public.tests_master t set category = o.new_category
from _old_category o where o.id = t.id;
