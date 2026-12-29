-- Collection routes and fees: one correct price for every way to give a sample.
--
-- What was wrong on 29/12/2026 (739 active tests, checked against each
-- provider's own feed or product pages): 360 tests had a card that disagreed
-- with the provider.
--   * provider_tests.home_kit_available defaulted to true and both phlebotomy
--     costs to 0.00, so a row inserted without them claimed a home kit and a
--     free blood draw.
--   * unified_provider_tests knew one fee per provider. It said "free if
--     self-arranged" on 20 Medichecks tests that only a partner clinic takes
--     (£35), called Goodbody Clinic's "organise my own" price an in-clinic
--     price, and added a blood-draw fee to stool and urine tests.
--   * It paired the clinical review type of the test with the review fee of an
--     older mapping row (Goodbody Advanced Well Woman: £234.99, sold at £175).
--   * It read a semen or other unlisted sample as "multiple", so as blood.
--
-- What each column means from here on is written on the column (section 2).
--
-- Additive and safe to run twice. On an empty copy it changes no rows. The old
-- value of every changed test is kept in
-- private.collection_data_before_20261229; section 7 says how to restore it.

-- First, or a refresh that starts half way waits for provider_tests while this file waits for its lock.
select pg_advisory_xact_lock(hashtextextended('cache.refresh_unified_provider_tests', 0));

-- 1. Fee rules ---------------------------------------------------------------
-- Two routes join: a nurse visiting you at home, and a blood draw you arrange
-- yourself. 'varies' means the provider sets it test by test, so the test's own
-- row holds the figure.
alter table public.provider_collection_fee_rules
  drop constraint if exists provider_collection_fee_rules_route_check;
alter table public.provider_collection_fee_rules
  add constraint provider_collection_fee_rules_route_check
  check (route in ('any', 'home_kit', 'clinic_only', 'home_visit', 'own_draw'));

comment on table public.provider_collection_fee_rules is
  'What a provider charges on top of the test price for each way of giving a sample, checked on its own pages on verified_at. home_kit, clinic_only (a clinic visit), home_visit (a nurse at your home) and own_draw (you arrange the blood draw) are the routes; any covers a route with no rule of its own. fee_type varies means the provider sets the fee test by test: read the row of the test. own_draw none means every test the provider sends a nurse for can also be drawn by someone you arrange. Blood-draw fees never apply to a sample that is not blood.';

-- The rules replaced here were (20261019113000): Goodbody clinic_only none,
-- Lola and Medichecks clinic_only self_arranged 35.
insert into public.provider_collection_fee_rules
  (provider_id, route, fee_type, fee_amount, note, source_url, verified_at)
values
  ('goodbody-clinic', 'clinic_only', 'varies', null,
   'Goodbody Clinic sets the price of a clinic visit test by test. It includes the blood draw.',
   'https://goodbodyclinic.com/products/full-blood-count-blood-test', '2026-12-28'),
  ('goodbody-clinic', 'home_visit', 'varies', null,
   'Goodbody Clinic sets the price of a nurse home visit test by test.',
   'https://goodbodyclinic.com/products/full-blood-count-blood-test', '2026-12-28'),
  ('goodbody-clinic', 'own_draw', 'varies', null,
   'This price does not cover the blood draw. You arrange it yourself, or pay Goodbody Clinic more for a clinic visit or a nurse home visit.',
   'https://goodbodyclinic.com/products/early-baby-gender-blood-test', '2026-12-28'),
  ('lola-health', 'clinic_only', 'fixed', 35.00,
   'Lola Health charges £35 for a clinic visit, or £45 for a home visit.',
   'https://lolahealth.com/products/core-health', '2026-12-28'),
  ('lola-health', 'home_visit', 'fixed', 45.00,
   'Lola Health charges £45 for a home visit.',
   'https://lolahealth.com/products/core-health', '2026-12-28'),
  ('lola-health', 'own_draw', 'varies', null,
   'This price does not cover the blood draw. You arrange it yourself, or pay Lola Health £35 for a clinic visit or £45 for a home visit.',
   'https://lolahealth.com/products/core-health', '2026-12-28'),
  ('london-health-company', 'home_kit', 'none', null,
   'The price includes the home kit.',
   'https://londonhealthcompany.co.uk/products/cortisol-blood-test', '2026-12-28'),
  ('london-medical-laboratory', 'home_visit', 'fixed', 80.00,
   'London Medical Laboratory charges £80 for a home phlebotomy visit.',
   'https://www.londonmedicallaboratory.com/product/vitamin-b12', '2026-12-28'),
  ('medichecks', 'clinic_only', 'fixed', 35.00,
   'Medichecks charges £35 for a visit to a partner clinic.',
   'https://www.medichecks.com/products/full-blood-count-fbc-blood-test', '2026-12-28'),
  ('medichecks', 'home_visit', 'fixed', 59.00,
   'Medichecks charges £59 for a nurse to visit you at home.',
   'https://www.medichecks.com/products/full-blood-count-fbc-blood-test', '2026-12-28'),
  ('medichecks', 'own_draw', 'none', null,
   'This price does not cover the blood draw. You arrange it yourself, or pay Medichecks £35 for a partner clinic or £59 for a nurse at home.',
   'https://www.medichecks.com/products/full-blood-count-fbc-blood-test', '2026-12-28'),
  ('randox', 'home_kit', 'none', null,
   'The price includes the home kit.',
   'https://randoxhealth.com/en-GB/product/home/amh-home-test', '2026-12-28'),
  ('randox', 'clinic_only', 'none', null,
   'The price includes the clinic appointment.',
   'https://randoxhealth.com/en-GB/product/clinic/amh-test', '2026-12-28'),
  ('sports-blood-tests', 'home_kit', 'none', null,
   'The price includes the finger-prick kit and return postage.',
   'https://www.sportsbloodtests.co.uk/blood-tests/runners/runner-male/', '2026-12-29'),
  ('sports-blood-tests', 'clinic_only', 'fixed', 45.00,
   'EDGE charges £45 for a blood draw at a partner clinic.',
   'https://www.sportsbloodtests.co.uk/blood-tests/runners/runner-male/', '2026-12-29'),
  ('sports-blood-tests', 'home_visit', 'fixed', 59.00,
   'EDGE charges £59 for a nurse to visit you at home.',
   'https://www.sportsbloodtests.co.uk/blood-tests/runners/runner-male/', '2026-12-29'),
  ('sports-blood-tests', 'own_draw', 'none', null,
   'This price does not cover the blood draw. You arrange it yourself, or pay EDGE £45 for a partner clinic or £59 for a nurse at home.',
   'https://www.sportsbloodtests.co.uk/blood-tests/runners/runner-male/', '2026-12-29')
on conflict (provider_id, route) do update
  set fee_type = excluded.fee_type,
      fee_amount = excluded.fee_amount,
      note = excluded.note,
      source_url = excluded.source_url,
      verified_at = excluded.verified_at
  where (provider_collection_fee_rules.fee_type, provider_collection_fee_rules.fee_amount,
         provider_collection_fee_rules.note, provider_collection_fee_rules.source_url)
    is distinct from (excluded.fee_type, excluded.fee_amount, excluded.note, excluded.source_url);

-- 2. Column defaults and meanings ---------------------------------------------
-- A row that says nothing about its collection now says nothing.
alter table public.provider_tests
  alter column home_kit_available drop default,
  alter column clinic_visit_available drop default,
  alter column home_phlebotomy_option drop default,
  alter column clinic_phlebotomy_cost drop default,
  alter column home_phlebotomy_cost drop default;

comment on column public.provider_tests.home_kit_available is
  'True when the provider sells this test as a kit you use yourself at home. Null when unknown.';
comment on column public.provider_tests.clinic_visit_available is
  'True when the provider sells this test with a clinic visit. Null when unknown.';
comment on column public.provider_tests.home_phlebotomy_option is
  'True when the provider sells this test with a nurse visiting you at home. Null when unknown.';
comment on column public.provider_tests.clinic_phlebotomy_cost is
  'What a clinic visit adds to price for this test. 0 means the price includes it. Null when not sold or not stated.';
comment on column public.provider_tests.home_phlebotomy_cost is
  'What a nurse home visit adds to price for this test. Null when not sold or not stated.';
comment on column public.provider_tests.collection_fee is
  'A collection charge every buyer of this test pays, above price (Medichecks tests only a partner clinic takes).';
comment on column public.provider_tests.collection_fee_type is
  'self_arranged when price buys the test without a blood draw and you arrange your own. Then collection_fee_amount is the cheapest blood draw the provider sells.';

-- 3. Correct the stored collection data ---------------------------------------
create schema if not exists private;
create table if not exists private.collection_data_before_20261229 (
  provider_test_id uuid primary key,
  old_values jsonb not null,
  recorded_at timestamptz not null default now()
);
alter table private.collection_data_before_20261229 enable row level security;
revoke all on private.collection_data_before_20261229 from public, anon, authenticated;
comment on table private.collection_data_before_20261229 is
  'Collection columns of provider_tests as they stood before migration 20261229130000 corrected them. Kept so the change can be undone.';

insert into private.collection_data_before_20261229 (provider_test_id, old_values)
select t.id, jsonb_build_object(
  'home_kit_available', t.home_kit_available,
  'clinic_visit_available', t.clinic_visit_available,
  'home_phlebotomy_option', t.home_phlebotomy_option,
  'clinic_phlebotomy_cost', t.clinic_phlebotomy_cost,
  'home_phlebotomy_cost', t.home_phlebotomy_cost,
  'collection_fee_type', t.collection_fee_type,
  'collection_fee_amount', t.collection_fee_amount,
  'sample_type', t.sample_type,
  'collection_method', t.collection_method,
  'is_addon', t.is_addon)
from public.provider_tests t
on conflict (provider_test_id) do nothing;

-- Tests checked one by one against the provider.
with wanted (id, home_kit, clinic, home_visit, clinic_cost, home_cost, fee_type, fee_amount, sample, method) as (
  values
    -- Clinilabs sells no home kit: 17 rows took the column default. Its qFIT is a stool test and its urine culture a urine test
    ('f08bcc16-4b9a-4b26-af24-7776fdc46453', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('2d620cc2-54f9-439a-af32-596acc2ed5bc', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('767cc61c-61ea-4cb5-a50c-5111d8bfd980', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('70e2e742-f3a0-445f-904a-1813faa24c12', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('ba755b99-5c0a-4253-bba3-26f3fd72d092', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('e65a0399-7104-4af0-9317-27acfa972f68', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('7612d897-8e53-4a13-9895-c64648a4f9f5', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('aa182af2-8cb1-4c0e-848d-eaced30f7cb6', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('073109ba-f4ac-4f49-9988-784b81133343', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('842a2e61-d6f4-4d1e-91ab-388094406998', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('7cdd0039-0b56-403a-8154-d9ce3bdf926f', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('0bdd85b3-bfb8-47f9-ab35-5cc034ccb4d2', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('afd348b5-34d7-442a-aa09-0e4ffb15d76d', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('60a56ada-54cb-4b02-ac11-1d89f6646171', false, true, false, null, null, null, null, 'Stool', null),
    ('0811496c-e24d-4895-9347-d58ad179ac26', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('481a0a64-e267-45ec-bc35-f2af4ea98003', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('a8a1ba64-b9c0-49a3-9771-b5e2582282eb', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    ('c0a7db8e-d24a-4741-a8b4-4408d67a8deb', false, true, false, null, null, null, null, 'Urine', null),
    ('6722f3be-6c63-4e4f-94fe-db7a62aeb3cb', false, true, false, 30.00, null, null, null, 'Venous blood', null),
    -- Goodbody Clinic: every option and price in its own product feed, 28/12/2026
    ('94684ca6-4c09-4164-a6a7-319080fef7fb', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'Clinic phlebotomy; home visit on request'),
    ('c129e8ee-f0c2-4205-bf97-350ef768685b', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'Clinic phlebotomy; home visit on request'),
    ('e4a0f3c5-23c9-4739-acb1-c70ea1855c98', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'Clinic phlebotomy; home visit on request'),
    ('c7ce9d34-a682-45f3-9f27-24e0d370b188', false, true, true, 30.00, 50.00, 'self_arranged', 30.00, 'Venous blood', 'Clinic visit, nurse home visit or your own blood draw'),
    ('322adb45-026c-46b8-98b3-3d1482f5c9af', true, true, true, 40.00, 60.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('e4e2ad34-dfbb-4766-8a37-5dfd08794725', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('81917079-590d-4660-9d4d-34e4249d1144', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('ce56ffe5-cb13-446d-8cea-ccbc63159f35', false, true, false, 0.00, null, null, null, 'Venous blood', 'In-clinic appointment — venous blood draw'),
    ('db4169b3-21eb-4765-a88e-ee51abdc9793', true, false, false, null, null, null, null, 'Stool', 'Self-collected home stool kit (FIT)'),
    ('48634a9a-af70-4169-af68-d8991817599e', true, true, true, 40.00, 70.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('436f0464-d9cf-4eb5-a43d-f342b0a3880b', true, true, true, 20.00, 40.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit; clinic phlebotomy; nurse home visit'),
    ('299f1b7c-6f44-4238-b289-5c6ac1fbf9a5', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('bb95cbfb-95d7-4bd5-9083-f3509ae2f129', true, true, true, 30.00, 50.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit; clinic phlebotomy; nurse home visit'),
    ('31c66950-14a5-4fc8-a109-239335d7234f', true, true, true, 30.00, 44.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('442c3703-d90a-4db7-a955-43ab7ccc1669', true, true, true, 20.00, 40.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit; clinic phlebotomy; nurse home visit'),
    ('e9a1b8a4-929b-4118-9668-caa845fca9d7', false, true, true, 45.00, 65.00, 'self_arranged', 45.00, 'Venous blood', 'Clinic visit, nurse home visit or your own blood draw'),
    ('5d76ea11-b99d-4f09-adec-137e100ab684', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('c204babb-7713-4962-a124-6961f53ea5a3', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('f54fb262-a401-4c1b-9d60-3214411fac61', false, true, true, 20.00, 60.00, 'self_arranged', 20.00, 'Venous', 'Clinic visit, nurse home visit or your own blood draw'),
    ('5505c35e-ac6b-4057-bc0d-1ef6e5d04073', true, true, true, 30.00, 50.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('a7017243-b3f8-4434-88f5-df31904fbb50', true, true, true, 30.00, 50.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('4ae4ae7c-015d-4e82-81a8-583d2da89a59', false, true, true, 0.00, 20.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('3ee1e171-4834-4393-af37-3978beb7879e', true, false, false, null, null, null, null, 'Finger-prick', 'Finger-prick home kit'),
    ('8b8d1532-9d36-4445-8d27-8615e6a9b145', false, true, true, 29.00, 60.00, 'self_arranged', 29.00, 'Venous blood', 'Clinic visit, nurse home visit or your own blood draw'),
    ('1968f984-299f-4a81-a716-2600f306b4ae', false, true, true, 30.00, 60.00, 'self_arranged', 30.00, 'Venous blood', 'Clinic visit, nurse home visit or your own blood draw'),
    ('4ccb33ba-eb21-4377-b577-34c468a2a1e4', false, true, true, 29.00, 60.00, 'self_arranged', 29.00, 'Venous blood', 'Clinic visit, nurse home visit or your own blood draw'),
    ('5bdfefe0-3861-49ba-ab46-51d5e3d93627', true, false, false, null, null, null, null, 'Vaginal swab', 'Self-collected home swab kit'),
    ('f4fb7b01-8078-4af2-b89d-16b987b16bdd', false, true, true, 0.00, 30.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('575a8164-d3d7-4862-87f7-fdfb373f921d', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('6279b8af-b32f-45bd-a585-a1165d194e54', true, true, true, 40.00, 60.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('3b97bf8b-b630-481f-92c3-08b25549d7fb', false, true, true, 0.00, 15.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('11f7cc59-c84f-444c-a742-e2b55acea433', true, true, true, 20.00, 40.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit; clinic phlebotomy; nurse home visit'),
    ('13bab82b-627b-4ca2-b0d6-a6aa6b4925b0', true, true, true, 20.00, 40.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit; clinic phlebotomy; nurse home visit'),
    ('2d4d14bf-bb37-4482-a50c-3aa476a31fa4', true, false, false, null, null, null, null, 'Finger-prick', 'Home finger-prick kit'),
    ('7607388f-dd18-4b5c-a8c7-1e5bfc0d69a5', true, true, true, 30.00, 50.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('d24607a8-2cf6-40cb-a46f-6480dfb7a4df', true, true, true, 40.00, 60.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('31859aa9-1fd6-4d1f-a44f-e8a912b94567', false, true, true, 20.00, 40.00, 'self_arranged', 20.00, 'Venous', 'Clinic visit, nurse home visit or your own blood draw'),
    ('8a07d58e-9744-4c05-bfc3-23e039137ba7', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('1738d44c-6a40-4382-bbd1-ed5bd1325af7', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('8c89d695-ddcc-44f6-b002-b54b87c90278', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('193e931b-3ce8-4070-bc57-529aab2f28f0', true, true, true, 40.00, 60.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('b3605c63-00fe-4b1e-9bc6-d0a022e8019e', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('54708c05-0d87-4b6b-979e-1d1872ec6122', false, true, true, 20.00, 40.00, 'self_arranged', 20.00, 'Venous blood', 'Clinic visit, nurse home visit or your own blood draw'),
    ('3702399b-1364-4d4f-a224-7327ec356d87', false, true, true, 0.00, 20.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('4296aa78-217e-444d-bab1-cb9061ff537a', false, true, true, 30.00, 50.00, 'self_arranged', 30.00, 'Venous blood (mother) and cheek swab (father)', 'Clinic visit, nurse home visit or your own blood draw'),
    ('dd4ad1db-4093-4321-85fa-f2278767c40e', true, true, true, 40.00, 60.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit; clinic phlebotomy; nurse home visit'),
    ('7cfb1912-1927-420e-8f9a-0e554130a6e0', true, true, true, 40.00, 60.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('32ca93e6-95b3-4d08-98f9-25d33af9e674', false, true, false, 0.00, null, null, null, 'Venous blood', 'In-clinic appointment — venous blood draw'),
    ('e4d0ee31-e86c-4550-9116-f0b97211275b', true, true, true, 30.00, 50.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('b95cc46c-6f03-4ee4-8d79-5117df6bef45', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('067afb28-284c-49e1-a160-1b9c14f67450', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('73846317-7ffc-4645-9dcd-df10e6697f68', true, true, true, 30.00, 60.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('36c8e57b-4769-48c6-ab94-7a9f9e0497ae', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'Clinic visit or nurse home visit'),
    ('edf883c9-c688-4a29-af91-83514dc06dd4', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'Clinic visit or nurse home visit'),
    ('cfdbd17c-4276-4527-9159-a51da6512591', false, true, true, 0.00, 20.00, null, null, 'Venous blood', 'In-clinic venous draw or nurse home visit'),
    ('3bb60288-c3d3-4d9e-b0fa-c7166701130a', false, true, true, 50.00, 80.00, 'self_arranged', 50.00, 'Venous', 'Clinic visit, nurse home visit or your own blood draw'),
    ('21e66cbd-22e6-4efc-81c5-51b765ea651b', true, true, true, 40.00, 60.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('73766d77-bc85-466d-868a-eed0cbce28e7', false, true, true, 0.00, 20.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    -- Lola Health: the options on each product page, 28/12/2026 (clinic +£35, home visit +£45)
    ('74d9940d-472f-4624-960c-5590c51b72cb', true, true, true, 35.00, 45.00, 'none', 0.00, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('af8cde1b-8b62-40c5-b5bd-893bb55724d8', true, true, true, 35.00, 45.00, 'none', 0.00, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('f6473b0c-c9d7-4ebc-8f5d-0a4718727034', false, true, true, 35.00, 45.00, 'self_arranged', 35.00, 'Venous', 'Clinic visit, nurse home visit or your own blood draw'),
    ('1a8b999c-32f6-4b44-95f7-ed82e05cd911', false, true, true, 35.00, 45.00, 'self_arranged', 35.00, 'Venous', 'Clinic visit, nurse home visit or your own blood draw'),
    ('d1a1d3e7-4ab1-47d4-94e5-98bd72596fe6', true, true, true, 35.00, 45.00, 'none', 0.00, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('0a9f97fb-39ec-48ac-8d1e-5723ea856d68', false, true, true, 35.00, 45.00, 'self_arranged', 35.00, 'Venous', 'Clinic visit, nurse home visit or your own blood draw'),
    ('2f5192bf-d19f-4472-8ce8-17dac776cfeb', true, true, true, 35.00, 45.00, 'none', 0.00, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('6c397fc5-f59c-4c83-a33e-ad855ea29eca', false, true, true, 35.00, 45.00, 'self_arranged', 35.00, 'Venous', 'Clinic visit, nurse home visit or your own blood draw'),
    ('ac6e1ebd-1031-4ba1-b58c-89116a90e049', true, true, true, 35.00, 45.00, 'none', 0.00, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('eed020e8-85e5-4987-83a6-d7dcb33dfa67', false, true, true, 35.00, 45.00, 'self_arranged', 35.00, 'Venous', 'Clinic visit, nurse home visit or your own blood draw'),
    ('c7d23e90-21bc-4d5d-b90a-ff4be934e9b9', true, true, true, 35.00, 45.00, 'none', 0.00, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('e3792441-c515-470e-8382-fedeb27f2826', true, false, false, null, null, 'none', 0.00, 'Finger-prick', 'Home finger-prick kit'),
    ('de0309fc-b613-429d-a93f-8b14d2ea0ac1', true, false, false, null, null, 'none', 0.00, 'Finger-prick', 'Home finger-prick kit'),
    ('fb8ce7fe-1704-4428-8adf-fc4420fd3f70', true, false, false, null, null, 'none', 0.00, 'Finger-prick', 'Home finger-prick kit'),
    ('28669be9-f672-49c7-9310-da8b64170681', true, false, false, null, null, 'none', 0.00, 'Urine', 'Home kit'),
    ('838bc9c7-8504-4b66-92dc-8184615ac112', false, true, true, 35.00, 45.00, 'self_arranged', 35.00, 'Venous', 'Clinic visit, nurse home visit or your own blood draw'),
    -- London Medical Laboratory: the options on each product page, 28/12/2026
    ('59d2e3c2-4ad1-41d6-a432-ce1d5fab518c', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('869c10b8-5ff4-4b58-96bc-be87ae0f352e', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('b890d3bc-cda7-4455-8f2e-a550049934fd', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('023871f1-826e-48d2-9bd3-8307c167d69e', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('33bc8bd3-c716-4c2e-8ecb-0bbbba68887e', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('661b2167-abdb-447e-a8fd-9854dd427696', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('18943d23-8462-4028-9e6f-a61553053e25', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('f747ecaa-5633-4031-9627-8cf68661a7d9', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('74d78b74-d14b-469b-b618-31eaeb3ffd09', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('2239a17e-b979-4a56-a8b1-a6ccb9fd60f4', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('a28eb3e5-388c-4ab9-a1a2-a416215bf39d', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('d57259ab-dfaf-46bf-b07f-e36904d09c15', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('9ab2ba8b-dfd1-4934-8aec-c50e30aed93c', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('116d9b6f-e037-4f06-a7ae-64dddac60741', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('5e4b48a1-153e-4220-a219-f5d1dc3a124a', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('743ffd7d-90e9-4478-9bb0-ec8a6e19af20', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('f2473637-cecd-409c-afeb-08b9ef574687', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('5951a4d4-c523-4740-a2ca-4913853295e7', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('8fe9e41b-87f1-4166-9899-98a106cd7d73', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('a9c07812-2d23-4347-af91-97d3a210f838', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('76f6c315-9ddf-4980-9286-47b5246e1e3c', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('a7c10d82-4545-43a2-915f-b9d193e40e7b', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('9c053f32-a4b4-4c03-b61c-72c552c76203', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('718aa3a7-3501-49ba-920f-ff79da0eabd8', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('4c2d124e-68cb-4a3f-a471-893cf4ba56d2', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('3355c156-454d-4927-a01a-d0d8471e3e73', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('ba1a5dd5-0e6e-4599-9a3b-26d535b38f7f', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('a437b6cf-5a5b-47bd-b5d4-b0c07a4729be', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('af4f5807-2472-4856-b293-35e7c7565c76', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('f7e7b6d9-4804-440a-89b6-42439ce1ce62', true, true, true, 35.00, 80.00, null, null, 'Finger-prick or venous', 'Home finger-prick kit, clinic visit or nurse home visit'),
    ('c25211fb-89e7-4fda-9870-bcec48e6684c', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('3753e7ca-6e1e-4f9d-87b6-20324dc81674', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('e6a13796-2eb4-43eb-bb56-f878ba0eea21', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    ('683991eb-a38e-4a81-82e0-458421bdebd4', false, true, true, 35.00, 80.00, null, null, 'Venous', 'Clinic visit or nurse home visit'),
    -- Medical Diagnosis: swab, stool and urine tests, which its £24 blood-draw fee does not cover
    ('5fe861b0-5b18-4a54-892c-c5880c6c7349', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('e6dbe6d7-c6b6-4258-979e-c584ca58db80', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('1f0651ff-5da5-4a3f-81d8-487e5da12b10', false, true, false, null, null, null, null, 'Stool', 'Clinic appt'),
    ('8572d681-3390-4963-aa32-4f309248668f', false, true, false, null, null, null, null, 'Stool', 'Clinic appt'),
    ('4283f026-4d61-496a-9b47-946a9266a095', false, true, false, null, null, null, null, 'Stool', 'Clinic appt'),
    ('89075f15-bb9c-4fcb-8087-375d4a9e22e3', false, true, false, null, null, null, null, 'Stool', 'Clinic appt'),
    ('475a5ffa-28de-4496-8b06-988f830f8f46', false, true, false, null, null, null, null, 'Stool', 'Clinic appt'),
    ('8b2e07cc-a1f6-45b5-a78b-a8507751f3f7', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('4967d517-472c-47c2-8e0a-2fe7fc66c982', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('79e78ee2-9ca5-4d77-964a-5f069313f1d7', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('dbd5380c-9690-43d8-b509-b297fa0645ad', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('a2e9277b-912c-42ea-a1c4-2fc2760e009b', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('971b058e-6037-47f2-9a45-5ffc603cdbbf', false, true, false, null, null, null, null, 'Stool', 'Clinic appt'),
    ('33608472-b345-42ca-b7c1-98686ad1088b', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('1525021c-2531-4b1b-8ed5-4756574142a7', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('26ea82e1-129a-4918-b7fb-ec9cce7ede20', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('713ff8aa-2342-4b3d-9b32-3ee5e3fa070a', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('8e1d0d69-2783-4278-8081-7ad6cb55a33a', false, true, false, null, null, null, null, 'Swab', 'Clinic appt'),
    ('6f5ca00e-6a09-433b-9e52-638f0f70bc60', false, true, false, null, null, null, null, 'Stool', 'Clinic appt'),
    ('75cb6df0-bdb0-4730-ba4c-712f5cecbd98', false, true, false, null, null, null, null, 'Stool', 'Clinic appt'),
    ('832e6f3c-1fab-4990-84ba-09a0367f208f', false, true, false, null, null, null, null, 'Urine', 'Clinic appt'),
    -- Medichecks: two kits whose tag (collection_method_saliva) the sync did not know
    ('937186f8-00bb-4208-a90b-f532db6d523a', true, false, false, null, null, null, null, 'Saliva', null),
    ('f650a1d7-a875-4b87-90d8-6efc4f186fca', true, false, false, null, null, null, null, 'Stool', null),
    -- EDGE: product pages, 29/12/2026. RED-S is a kit only. Advanced testosterone has every option
    ('13dade36-594d-4a29-a491-338dd671753a', true, true, true, 45.00, 59.00, null, null, 'Finger-prick', 'Home finger-prick kit, clinic visit, nurse home visit or your own blood draw'),
    ('6e6bda0f-4e82-403c-99dc-0a0307150835', true, false, false, null, null, null, null, 'Finger-prick', 'Home finger-prick kit')
)
update public.provider_tests t
set home_kit_available = w.home_kit,
    clinic_visit_available = w.clinic,
    home_phlebotomy_option = w.home_visit,
    clinic_phlebotomy_cost = w.clinic_cost::numeric,
    home_phlebotomy_cost = w.home_cost::numeric,
    collection_fee_type = w.fee_type,
    collection_fee_amount = w.fee_amount::numeric,
    sample_type = w.sample,
    collection_method = w.method
from wanted w
where t.id = w.id::uuid
  and (t.home_kit_available, t.clinic_visit_available, t.home_phlebotomy_option,
       t.clinic_phlebotomy_cost, t.home_phlebotomy_cost, t.collection_fee_type,
       t.collection_fee_amount, t.sample_type, t.collection_method)
    is distinct from
      (w.home_kit, w.clinic, w.home_visit, w.clinic_cost::numeric, w.home_cost::numeric,
       w.fee_type, w.fee_amount::numeric, w.sample, w.method);

-- Lola Health add-ons the sync stored as tests of their own. Each page calls
-- the product an add-on. An add-on uses the sample of the main test.
update public.provider_tests t
set is_addon = true
where t.provider_id = 'lola-health'
  and t.is_addon is not true
  and t.id in (
    '2196590e-1bfb-4b18-8779-c079e9280f51',
    '22f0ecaa-1d0b-4946-9346-a90d509ceb2c',
    'fff622ea-b37c-439e-bd0e-4545322f8fbd',
    'fa660714-246f-42a9-ab5a-d93cb37a8898',
    '6413a4f2-ed03-4678-96ee-73ab380d0a93',
    '138e2352-3ead-4665-8b52-4ebc1c58f5c2',
    'cc7f9222-c323-4e7b-9d08-151c6f2750a2',
    '2e8acf27-acca-4cc7-9e57-1bc5295bb139',
    'bf964120-9329-42c6-8e97-9ad2bfafadf5',
    'd63bfebc-a07f-4d97-9aba-1ad15d1154d6',
    '21297c5f-5ede-4965-9fd1-ededa1fd6f0a',
    'ccabbe33-8d55-400b-9b82-0226f38df024',
    'f8366982-86fa-4d4f-bf00-764836f6edd3',
    'aa4d4fc8-f745-466e-9462-05a22d42d21e'
  );

-- Provider-wide blood-draw fees, on every blood test of that provider.
-- Medical Diagnosis raised its fee from £21 to £24; Clinilabs starts at £30.
update public.provider_tests t
set clinic_phlebotomy_cost = f.fee
from (values ('medical-diagnosis', 24.00), ('clinilabs', 30.00)) as f (provider_id, fee)
where t.provider_id = f.provider_id
  and t.clinic_visit_available
  and t.sample_type ~* 'blood|venous'
  and t.clinic_phlebotomy_cost is distinct from f.fee;

-- 0.00 was the column default, not a fact. Only Goodbody Clinic and Randox
-- include the clinic blood draw in a price, and no provider sends a nurse free.
update public.provider_tests t
set clinic_phlebotomy_cost = null
where t.clinic_phlebotomy_cost = 0
  and (t.provider_id not in ('goodbody-clinic', 'randox') or t.clinic_visit_available is not true);
update public.provider_tests t
set home_phlebotomy_cost = null
where t.home_phlebotomy_cost = 0;

delete from private.collection_data_before_20261229 s
using public.provider_tests t
where t.id = s.provider_test_id
  and s.old_values = jsonb_build_object(
    'home_kit_available', t.home_kit_available,
    'clinic_visit_available', t.clinic_visit_available,
    'home_phlebotomy_option', t.home_phlebotomy_option,
    'clinic_phlebotomy_cost', t.clinic_phlebotomy_cost,
    'home_phlebotomy_cost', t.home_phlebotomy_cost,
    'collection_fee_type', t.collection_fee_type,
    'collection_fee_amount', t.collection_fee_amount,
    'sample_type', t.sample_type,
    'collection_method', t.collection_method,
    'is_addon', t.is_addon);

-- 4. The public price listing ---------------------------------------------------
-- Same 38 columns in the same order. The fee columns describe the cheapest
-- route: the fee it adds, or self_arranged when you arrange the blood draw.
-- src/lib/collection-routes.ts takes the same steps for the other routes, and
-- scripts/sql-tests/run-collection-routes.sh holds both to the same real rows.
drop materialized view if exists cache.unified_provider_tests_mv_next;
create materialized view cache.unified_provider_tests_mv_next as
with rules as (
  select r.provider_id,
    max(r.fee_type) filter (where r.route = 'home_kit') as kit_type,
    max(r.fee_amount) filter (where r.route = 'home_kit') as kit_amount,
    max(r.note) filter (where r.route = 'home_kit') as kit_note,
    max(r.fee_type) filter (where r.route = 'clinic_only') as clinic_type,
    max(r.fee_amount) filter (where r.route = 'clinic_only') as clinic_amount,
    max(r.note) filter (where r.route = 'clinic_only') as clinic_note,
    max(r.fee_type) filter (where r.route = 'any') as any_type,
    max(r.fee_amount) filter (where r.route = 'any') as any_amount,
    max(r.note) filter (where r.route = 'any') as any_note,
    max(r.fee_type) filter (where r.route = 'home_visit') as visit_type,
    max(r.fee_amount) filter (where r.route = 'home_visit') as visit_amount,
    max(r.note) filter (where r.route = 'home_visit') as visit_note,
    max(r.fee_type) filter (where r.route = 'own_draw') as own_type,
    max(r.note) filter (where r.route = 'own_draw') as own_note
  from public.provider_collection_fee_rules r
  group by r.provider_id
), listed as (
  select pt.id, pt.provider_id, pt.test_name, pt.description, pt.price, pt.original_price, pt.discount_percentage,
         pt.is_addon, pt.canonical_category, pt.sample_type, pt.collection_method, pt.collection_fee_type,
         pt.collection_fee, pt.clinic_phlebotomy_cost, pt.home_phlebotomy_cost, pt.home_phlebotomy_option,
         pt.clinical_review_type, pt.clinical_review_fee, pt.biomarker_count,
         pt.biomarkers_list, pt.turnaround_days_text, pt.url, pt.url_verified, pt.image_url, pt.is_popular,
         pt.popularity_rank, pt.scraped_at, pt.updated_at, pt.home_kit_available, pt.clinic_visit_available,
         pt.location_options, pt.lab_ukas_accredited, pt.lab_cqc_regulated, pt.lab_iso15189, pt.last_validated_at,
         m.sample_type as m_sample_type, m.collection_method as m_collection_method,
         m.clinical_review_type as m_clinical_review_type, m.clinical_review_fee as m_clinical_review_fee
  from public.provider_tests pt
  left join lateral (
    select m2.sample_type, m2.collection_method, m2.clinical_review_type, m2.clinical_review_fee
    from public.provider_test_mapping m2
    where m2.provider_id = pt.provider_id
      and m2.provider_test_id = pt.provider_test_id
      and m2.availability_status = 'available'
    order by (m2.provider_test_uuid = pt.id) desc nulls last,
             (m2.sample_type is not null or m2.collection_method is not null or m2.collection_fee_type is not null or m2.clinical_review_type is not null) desc,
             m2.updated_at desc nulls last,
             m2.id
    limit 1
  ) m on true
  where pt.is_active = true
), sampled as (
  select l.*,
    -- The test's own wording first. The mapping row is older.
    case
      when nullif(btrim(l.sample_type), '') is null then l.m_sample_type
      when l.sample_type ~* 'capillary|quickdraw' then 'capillary'
      when l.sample_type ~* 'nail' then 'nail'
      when l.sample_type ~* 'semen|sperm' then 'semen'
      when l.sample_type ~* 'venous|blood' and l.sample_type ~* 'urine|swab|stool|saliva' then 'multiple'
      when l.sample_type ~* 'urine' and l.sample_type ~* 'swab' then 'urine_or_swab'
      when l.sample_type ~* 'finger' and l.sample_type ~* 'venous|blood' then 'multiple'
      when l.sample_type ~* 'finger' then 'finger_prick'
      when l.sample_type ~* 'venous|blood' then 'venous'
      when l.sample_type ~* 'saliva' then 'saliva'
      when l.sample_type ~* 'stool|faec' then 'stool'
      when l.sample_type ~* 'urine' then 'urine'
      when l.sample_type ~* 'cheek|buccal' then 'buccal_swab'
      when l.sample_type ~* 'swab' then 'swab'
      else 'other'
    end as norm_sample_type,
    -- Type and fee from the same source, never one from each.
    coalesce(l.clinical_review_type, l.m_clinical_review_type) as review_type,
    case when l.clinical_review_type is not null then l.clinical_review_fee else l.m_clinical_review_fee end as review_fee
  from listed l
), sold as (
  select s.*,
    s.norm_sample_type is null or s.norm_sample_type = any (array['venous', 'finger_prick', 'capillary', 'multiple']) as is_blood,
    s.is_addon is not true and s.home_kit_available is true as sells_kit,
    s.is_addon is not true and s.clinic_visit_available is true as sells_clinic,
    s.is_addon is not true and (s.home_phlebotomy_cost > 0 or s.home_phlebotomy_option is true) as sells_visit
  from sampled s
), charged as (
  select s.*, r.kit_note, r.visit_note, r.own_note,
    coalesce(r.kit_type, r.any_type) as kit_type,
    coalesce(r.clinic_type, r.any_type) as clinic_type,
    case when r.clinic_type is null then r.any_note else r.clinic_note end as clinic_note,
    r.visit_type,
    s.is_blood and s.is_addon is not true and (
      s.collection_fee_type = 'self_arranged'
      or (s.collection_fee_type is null and s.sells_visit and r.own_type = 'none')
    ) as sells_own_draw,
    -- What each route adds to the price. Null when not sold or not stated.
    case when s.sells_kit then
      case when coalesce(r.kit_type, r.any_type) = 'none' then 0
           else case when r.kit_type is null then r.any_amount else r.kit_amount end
      end
    end as kit_fee,
    case when s.sells_clinic then
      case
        when not s.is_blood then
          case when coalesce(r.clinic_type, r.any_type) = 'none' then 0 else nullif(s.collection_fee, 0) end
        when case when r.clinic_type is null then r.any_amount else r.clinic_amount end > 0
          then case when r.clinic_type is null then r.any_amount else r.clinic_amount end
        when s.clinic_phlebotomy_cost > 0 then s.clinic_phlebotomy_cost
        when coalesce(r.clinic_type, r.any_type) = 'none' then 0
        when coalesce(r.clinic_type, r.any_type) = 'varies' then s.clinic_phlebotomy_cost
      end
    end as clinic_fee,
    case when s.sells_visit and s.is_blood
      then coalesce(r.visit_amount, nullif(s.home_phlebotomy_cost, 0))
    end as visit_fee
  from sold s
  left join rules r on r.provider_id = s.provider_id
), cheapest as (
  select c.*,
    -- least() skips nulls, so a route with no stated fee never wins.
    least(c.kit_fee, c.clinic_fee, c.visit_fee, case when c.sells_own_draw then 0 end) as best_fee
  from charged c
), routed as (
  select c.*,
    -- At the same price the route that includes more comes first.
    case
      when c.best_fee is null then null
      when c.kit_fee = c.best_fee then 'home_kit'
      when c.clinic_fee = c.best_fee then 'clinic'
      when c.visit_fee = c.best_fee then 'home_visit'
      else 'own_draw'
    end as best_route
  from cheapest c
)
select
  id,
  provider_id,
  case provider_id
    when 'sports-blood-tests' then 'EDGE'
    when 'randox' then 'Randox Health'
    when 'medichecks' then 'Medichecks'
    when 'lola-health' then 'Lola Health'
    when 'goodbody-clinic' then 'Goodbody Clinic'
    when 'london-medical-laboratory' then 'London Medical Laboratory'
    when 'london-health-company' then 'London Health Company'
    when 'medical-diagnosis' then 'Medical Diagnosis'
    when 'clinilabs' then 'Clinilabs'
    else initcap(replace(provider_id, '-', ' '))
  end as provider_name,
  test_name,
  description,
  price,
  original_price,
  discount_percentage,
  is_addon,
  case lower(coalesce(canonical_category, ''))
    when 'gut' then 'gut-health'
    when 'vitamins-minerals' then 'vitamins'
    when '' then null::text
    else lower(canonical_category)
  end as category_primary,
  case lower(coalesce(canonical_category, ''))
    when 'general-health' then 'General Health'
    when 'heart' then 'Cardiovascular'
    when 'diabetes' then 'Metabolic & Diabetes'
    when 'thyroid' then 'Thyroid'
    when 'vitamins' then 'Nutrition & Vitamins'
    when 'vitamins-minerals' then 'Nutrition & Vitamins'
    when 'liver-health' then 'Liver Health'
    when 'liver' then 'Liver Health'
    when 'kidney-health' then 'Kidney Health'
    when 'mens-health' then 'Men''s Health'
    when 'womens-health' then 'Women''s Health'
    when 'sports-performance' then 'Sports & Performance'
    when 'inflammation' then 'Inflammation'
    when 'wellness' then 'Wellness'
    when 'blood-health' then 'Blood Health'
    when 'cancer-screening' then 'Cancer & Tumour Markers'
    when 'fertility' then 'Fertility & Reproductive'
    when 'general-wellness' then 'General Wellness'
    when 'sexual-health' then 'Sexual Health'
    when 'gut-health' then 'Gut Health'
    when 'gut' then 'Gut Health'
    when 'allergy' then 'Allergy & Immunology'
    when 'allergy-testing' then 'Allergy & Immunology'
    when 'genetic-testing' then 'Genetic Testing'
    when 'hormones' then 'Hormones & Endocrine'
    else 'Other'
  end as body_system,
  norm_sample_type as sample_type,
  sample_type as sample_type_raw,
  coalesce(collection_method, m_collection_method) as collection_method,
  case
    when best_route = 'own_draw' then 'self_arranged'
    when best_fee = 0 then 'none'
    when (best_route = 'home_kit' and kit_type = 'from')
      or (best_route = 'clinic' and is_blood and clinic_type = 'from')
      or (best_route = 'home_visit' and visit_type = 'from') then 'from'
    when best_fee > 0 then 'fixed'
  end as collection_fee_type,
  case
    -- What the provider asks for its cheapest blood draw.
    when best_route = 'own_draw' then least(nullif(clinic_fee, 0), nullif(visit_fee, 0))
    else nullif(best_fee, 0)
  end::numeric(6,2) as collection_fee_amount,
  review_type as clinical_review_type,
  review_fee::numeric(6,2) as clinical_review_fee,
  -- No price, no total: a test without a price never shows its fee as one.
  nullif(price, 0)
    + coalesce(best_fee, 0::numeric)
    + case
        when review_type is not null
         and review_type <> all (array['optional', 'not_included', 'not_available'])
        then coalesce(review_fee, 0::numeric)
        else 0::numeric
      end as total_expected_cost,
  biomarker_count,
  biomarkers_list,
  coalesce(jsonb_array_length(case when jsonb_typeof(biomarkers_list) = 'array' then biomarkers_list else '[]'::jsonb end), 0) as biomarkers_listed,
  turnaround_days_text,
  url,
  url_verified,
  image_url,
  is_popular,
  popularity_rank,
  scraped_at,
  updated_at,
  home_kit_available,
  clinic_visit_available,
  location_options,
  lab_ukas_accredited,
  lab_cqc_regulated,
  lab_iso15189,
  case best_route
    when 'home_kit' then kit_note
    when 'clinic' then case when is_blood or clinic_type = 'none' then clinic_note end
    when 'home_visit' then visit_note
    when 'own_draw' then own_note
  end as collection_fee_note,
  coalesce(last_validated_at, scraped_at) as price_checked_at
from routed
with data;

create unique index unified_provider_tests_mv_next_id_key on cache.unified_provider_tests_mv_next (id);
analyze cache.unified_provider_tests_mv_next;
revoke all on cache.unified_provider_tests_mv_next from public, anon, authenticated, service_role;
grant select on cache.unified_provider_tests_mv_next to anon, authenticated, service_role;

-- Swap in one step, under the lock taken at the top. The public view is
-- replaced, not dropped, so everything that reads it stays.
do $$
begin
  create or replace view public.unified_provider_tests
  with (security_invoker = true) as
  select id, provider_id, provider_name, test_name, description, price, original_price, discount_percentage,
         is_addon, category_primary, body_system, sample_type, sample_type_raw, collection_method,
         collection_fee_type, collection_fee_amount, clinical_review_type, clinical_review_fee,
         total_expected_cost, biomarker_count, biomarkers_list, biomarkers_listed, turnaround_days_text,
         url, url_verified, image_url, is_popular, popularity_rank, scraped_at, updated_at,
         home_kit_available, clinic_visit_available, location_options, lab_ukas_accredited,
         lab_cqc_regulated, lab_iso15189, collection_fee_note, price_checked_at
  from cache.unified_provider_tests_mv_next;
  drop materialized view if exists cache.unified_provider_tests_mv;
  alter materialized view cache.unified_provider_tests_mv_next rename to unified_provider_tests_mv;
  alter index cache.unified_provider_tests_mv_next_id_key rename to unified_provider_tests_mv_id_key;
end $$;

comment on materialized view cache.unified_provider_tests_mv is
  'Precomputed rows behind public.unified_provider_tests. Refreshed by cache.refresh_unified_provider_tests() (pg_cron job refresh-catalogue-cache). Applies the anon RLS filter on provider_test_mapping (availability_status = available).';
comment on view public.unified_provider_tests is
  'One row per active provider test, read from cache.unified_provider_tests_mv. The copy refreshes within about a minute of any change to provider_tests, provider_test_mapping or provider_collection_fee_rules. The collection_fee columns and total_expected_cost describe the cheapest way to give the sample; self_arranged means total_expected_cost leaves the blood draw out and collection_fee_amount is the cheapest draw the provider sells. price_checked_at is when the 6-hourly sync last confirmed the row on the provider site.';

-- 5. The public API quotes the same price as the site ----------------------------
-- It worked its total out from the stored columns, so 331 of 739 tests differed.
create or replace view public.api_v1_tests
with (security_invoker = on) as
select
  pt.id,
  pt.provider_id,
  coalesce(pm.provider_name, initcap(replace(pt.provider_id, '-', ' '))) as provider_name,
  pt.test_name,
  nullif(lower(pt.canonical_category), '') as category,
  coalesce(pt.is_addon, false) as is_addon,
  pt.price as price_gbp,
  coalesce(u.total_expected_cost, pt.price) as total_expected_cost_gbp,
  coalesce(u.collection_fee_type in ('fixed', 'from'), false) as total_includes_collection_fee,
  pt.collection_method,
  u.collection_fee_type,
  u.collection_fee_amount as collection_fee_gbp,
  pt.home_phlebotomy_cost as home_phlebotomy_cost_gbp,
  pt.clinic_phlebotomy_cost as clinic_phlebotomy_cost_gbp,
  u.clinical_review_type,
  u.clinical_review_fee as clinical_review_fee_gbp,
  pt.sample_type,
  coalesce(pt.home_kit_available, false) as home_kit_available,
  coalesce(pt.clinic_visit_available, false) as clinic_visit_available,
  to_jsonb(array_remove(array[
    case when pt.home_kit_available then 'home_kit' end,
    case when pt.clinic_visit_available then 'clinic_visit' end
  ], null)) as location_options,
  pt.turnaround_days,
  pt.turnaround_days_text as turnaround_text,
  pt.biomarker_count,
  case when jsonb_typeof(pt.biomarkers_list) = 'array' then pt.biomarkers_list else '[]'::jsonb end as biomarkers,
  pt.gender_specific,
  pt.url as provider_url,
  coalesce(pt.url_verified, false) as provider_url_verified,
  coalesce(pt.last_validated_at, pt.scraped_at) as last_checked_at,
  coalesce(pt.last_validated_at, pt.scraped_at) < now() - interval '7 days' as price_check_stale
from public.provider_tests pt
left join public.unified_provider_tests u on u.id = pt.id
left join public.provider_metadata pm on pm.slug = pt.provider_id
where pt.is_active = true
  and pt.price > 0
  and pt.test_name !~* '(\[collection method\]|^collection method|phlebotomy course|award in)';

comment on view public.api_v1_tests is
  'Public API v1 contract. Active, priced tests only, non-test rows excluded. Totals and collection fees come from unified_provider_tests, so the API and the site quote the same price: the cheapest way to give the sample. collection_fee_type self_arranged means the total leaves the blood draw out. price_check_stale = not re-checked for 7+ days.';

-- 6. Checks ------------------------------------------------------------------
do $$
declare
  v_active bigint;
  v_copy bigint;
  v_bad bigint;
begin
  select count(*) into v_active from public.provider_tests where is_active = true;
  select count(*) into v_copy from public.unified_provider_tests;
  if v_copy <> v_active then
    raise exception 'unified_provider_tests holds % rows for % active tests', v_copy, v_active;
  end if;
  select count(*) into v_bad from public.unified_provider_tests
  where total_expected_cost < price
     or (is_addon and collection_fee_type is not null)
     or (collection_fee_type in ('fixed', 'from') and coalesce(collection_fee_amount, 0) <= 0);
  if v_bad > 0 then
    raise exception 'unified_provider_tests holds % rows with an impossible collection fee', v_bad;
  end if;
end $$;

-- 7. To undo the data corrections -----------------------------------------------
-- update public.provider_tests t
-- set home_kit_available = (s.old_values->>'home_kit_available')::boolean,
--     clinic_visit_available = (s.old_values->>'clinic_visit_available')::boolean,
--     home_phlebotomy_option = (s.old_values->>'home_phlebotomy_option')::boolean,
--     clinic_phlebotomy_cost = (s.old_values->>'clinic_phlebotomy_cost')::numeric,
--     home_phlebotomy_cost = (s.old_values->>'home_phlebotomy_cost')::numeric,
--     collection_fee_type = s.old_values->>'collection_fee_type',
--     collection_fee_amount = (s.old_values->>'collection_fee_amount')::numeric,
--     sample_type = s.old_values->>'sample_type',
--     collection_method = s.old_values->>'collection_method',
--     is_addon = (s.old_values->>'is_addon')::boolean
-- from private.collection_data_before_20261229 s
-- where s.provider_test_id = t.id;
-- The rules and the view before this change are in 20261019113000 and
-- 20261216113933.
