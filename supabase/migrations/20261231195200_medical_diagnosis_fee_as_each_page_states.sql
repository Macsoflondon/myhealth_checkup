-- Medical Diagnosis's blood draw fee is the one each page states.
--
-- The rule added £24 to every Medical Diagnosis blood test. The provider prints
-- "Phlebotomy service fee: £24." in a notice under a product, page by page. Of
-- the 16 blood test pages saved on 28/12/2026, 11 carry it and 5 do not
-- (Comprehensive Profile plus Premium Report, Detox Profile Plus, Men's
-- Essentials, Men's Essentials Plus, Women's Hormones), and no saved page says
-- that it holds for every test. So the rule now says that the fee varies,
-- as Goodbody Clinic's does, and the amount comes from the test's own
-- clinic_phlebotomy_cost, which mhc-page-scrape writes from the page on every
-- read and leaves empty when the page states none.
--
-- What changes when this runs: nothing a visitor sees. All 213 stored blood
-- tests of the provider (130 of them listed) hold 24 in
-- clinic_phlebotomy_cost (SELECT on 31/12/2026), so every fee, note and total
-- stays. The tests whose page is silent lose the fee when the sync next reads
-- them, about a fifth of the catalogue a run.
-- Safe to run twice.
--
-- Undo:
--   update public.provider_collection_fee_rules set fee_type = 'fixed', fee_amount = 24.00
--   where provider_id = 'medical-diagnosis' and route = 'clinic_only';

update public.provider_collection_fee_rules
set fee_type = 'varies', fee_amount = null
where provider_id = 'medical-diagnosis' and route = 'clinic_only'
  and (fee_type, fee_amount) is distinct from ('varies'::text, null::numeric);
