-- What: writes the register check of 30 and 31 December 2026 into
-- public.provider_accreditations.
--
-- Why: the 27 rows were seeded on 30/12/2026 from the research record as it
-- stood in August. Two researchers then checked all nine providers against
-- the UKAS and CQC registers, the second without relying on the first. This
-- file records only what both of them found. Where they did not both confirm
-- a thing, the row keeps what it held.
--
-- What changes:
--   1. London Health Company, CQC: claimed -> verified. Provider 1-18901361355
--      is registered for diagnostic and screening procedures.
--   2. Lola Health, CQC: none -> verified, covers_testing false. Lola Health
--      Ltd has been registered since 25/09/2026, for "Treatment of disease,
--      disorder or injury" only. A registration that does not cover testing
--      shows no badge beside tests, so nothing a visitor sees changes.
--   3. London Medical Laboratory, CQC: the reference names the current entry.
--      The entry recorded before belongs to a company that is in liquidation.
--   4. Medichecks, UKAS and ISO 15189: the row names the one partner laboratory
--      that both checks tied to Medichecks (Inuvi Diagnostics Limited, 10641).
--      Medichecks names three laboratories. The other two stay out of the row
--      until their numbers are tied to Medichecks.
--   5. The verified rows gain the holder's registered name, the register
--      address, the page that ties the provider to the holder, and the date.
--
-- What a visitor sees after the next publish: London Health Company's 28
-- listed tests gain the CQC flag. No other flag changes.
--
-- Not changed: Goodbody, Lola and EDGE name no laboratory, so their UKAS rows
-- stay "claimed" and show nothing. EDGE has no CQC entry that could be found.
--
-- The UKAS schedules were read through a page reader, not as the documents
-- themselves. A person should open the five schedule addresses below once.
--
-- No date on provider_tests moves: the record's own trigger is off while the
-- rows change, and the block at the end is the one migration 20261231100000
-- uses to bring the three stored columns into line.
--
-- To undo: run the updates below with the values of section 2 of migration
-- 20261231100000, then the block at the end of this file again.

alter table public.provider_accreditations disable trigger provider_accreditations_reach_tests;

-- 1. London Health Company, CQC
update public.provider_accreditations
set status = 'verified',
    holder_name = 'London Health Company (LHC) Ltd',
    holder_is_partner = false,
    reference = 'Provider ID 1-18901361355, Location ID 1-21620242165',
    register_url = 'https://www.cqc.org.uk/provider/1-18901361355',
    evidence_url = 'https://londonhealthcompany.co.uk/pages/our-laboratory',
    covers_testing = true,
    scope_note = 'Registered for diagnostic and screening procedures.',
    checked_on = date '2026-12-31',
    note = 'CQC provider 1-18901361355, location 1-21620242165. The register shows 1 Dock Road, E16. The provider''s contact page shows 42 New Road, E1.'
where provider_id = 'london-health-company' and scheme = 'cqc';

-- 2. Lola Health, CQC: registered, but not for testing
update public.provider_accreditations
set status = 'verified',
    holder_name = 'Lola Health Ltd',
    holder_is_partner = false,
    reference = 'Provider ID 1-26019254770',
    register_url = 'https://www.cqc.org.uk/provider/1-26019254770',
    evidence_url = 'https://lolahealth.com/patient-safety/tests-and-results',
    covers_testing = false,
    scope_note = 'Registered for treatment of disease, disorder or injury only. The registration does not cover diagnostic and screening procedures.',
    checked_on = date '2026-12-31',
    note = 'CQC provider 1-26019254770, registered 25/09/2026. Regulated activity: treatment of disease, disorder or injury.'
where provider_id = 'lola-health' and scheme = 'cqc';

-- 3. London Medical Laboratory, CQC: the current entry
update public.provider_accreditations
set holder_name = 'London Medical Laboratory Ltd',
    holder_is_partner = false,
    reference = 'Provider ID 1-21677335073, Location ID 1-24889329196',
    register_url = 'https://www.cqc.org.uk/provider/1-21677335073',
    evidence_url = 'https://www.londonmedicallaboratory.com/page/terms-conditions',
    covers_testing = true,
    scope_note = 'Registered for diagnostic and screening procedures.',
    checked_on = date '2026-12-31',
    note = 'CQC provider 1-21677335073, location 1-24889329196. The entry recorded before (location 1-4123098323) belongs to company 10463817, which is in liquidation. The provider''s privacy policy still names that company.'
where provider_id = 'london-medical-laboratory' and scheme = 'cqc';

-- 4. Medichecks, UKAS and ISO 15189: the partner laboratory both checks tied to it
update public.provider_accreditations
set holder_name = 'Inuvi Diagnostics Limited',
    holder_is_partner = true,
    reference = 'Lab No. 10641',
    register_url = 'https://www.ukas.com/download-schedule/10641/Medical/',
    evidence_url = 'https://support.medichecks.com/hc/en-gb/articles/360020460633-Where-will-my-sample-be-tested',
    scope_note = 'Medichecks names three partner laboratories. This is the one checked on the UKAS register and tied to Medichecks. Another of the three may analyse a sample.',
    checked_on = date '2026-12-31',
    note = 'UKAS ISO 15189:2022, Inuvi Diagnostics Limited, 10641, schedule issued 20/05/2026. Medichecks also names Eurofins Clinical Diagnostics and The Doctors Laboratory. Eurofins 9256 was not confirmed by both checks. Medichecks does not say which of The Doctors Laboratory''s accreditations applies. Medichecks.com Ltd holds no UKAS accreditation of its own.'
where provider_id = 'medichecks' and scheme in ('ukas', 'iso15189');

-- 5. The rows both checks confirmed: names, addresses and the date
update public.provider_accreditations
set holder_name = 'Clinilabs Limited',
    holder_is_partner = false,
    register_url = 'https://www.ukas.com/download-schedule/27641/Medical',
    evidence_url = 'https://www.clinilabs.co.uk/',
    scope_note = 'The schedule covers biochemistry and haematology.',
    checked_on = date '2026-12-31'
where provider_id = 'clinilabs' and scheme in ('ukas', 'iso15189');

update public.provider_accreditations
set holder_name = 'Clinilabs Limited',
    holder_is_partner = false,
    reference = 'Provider ID 1-12404544065, Location ID 1-12815843796',
    register_url = 'https://www.cqc.org.uk/provider/1-12404544065',
    evidence_url = 'https://www.clinilabs.co.uk/',
    covers_testing = true,
    scope_note = 'Registered for diagnostic and screening procedures.',
    checked_on = date '2026-12-31'
where provider_id = 'clinilabs' and scheme = 'cqc';

update public.provider_accreditations
set holder_name = 'Medical Diagnosis Ltd',
    holder_is_partner = false,
    register_url = 'https://www.ukas.com/download-schedule/8567/Medical',
    evidence_url = 'https://www.medical-diagnosis.co.uk/',
    scope_note = 'The schedule covers biochemistry with hormones, immunology and serology, haematology and coagulation.',
    checked_on = date '2026-12-31'
where provider_id = 'medical-diagnosis' and scheme in ('ukas', 'iso15189');

update public.provider_accreditations
set holder_name = 'Medical Diagnosis Limited',
    holder_is_partner = false,
    register_url = 'https://www.cqc.org.uk/provider/1-197751605',
    evidence_url = 'https://www.medical-diagnosis.co.uk/',
    covers_testing = true,
    scope_note = 'Registered for diagnostic and screening procedures.',
    checked_on = date '2026-12-31'
where provider_id = 'medical-diagnosis' and scheme = 'cqc';

update public.provider_accreditations
set holder_name = 'Randox Clinical Laboratory Services Limited',
    holder_is_partner = false,
    register_url = 'https://www.ukas.com/download-schedule/9329/Medical',
    evidence_url = 'https://randoxhealth.com/en-GB/science-explained',
    scope_note = 'The schedule covers haematology and coagulation, biochemistry, microbiology and virology, not all at every site. Randox Health says an approved third party may do the testing.',
    checked_on = date '2026-12-31'
where provider_id = 'randox' and scheme in ('ukas', 'iso15189');

update public.provider_accreditations
set holder_name = 'Randox Health London Ltd',
    holder_is_partner = false,
    register_url = 'https://www.cqc.org.uk/provider/1-2087566821',
    evidence_url = 'https://randoxhealth.com/en-GB/terms-and-conditions',
    covers_testing = true,
    scope_note = 'Registered for diagnostic and screening procedures. Covers its clinics in England.',
    checked_on = date '2026-12-31'
where provider_id = 'randox' and scheme = 'cqc';

update public.provider_accreditations
set holder_name = 'Goodbody Wellness Limited',
    holder_is_partner = false,
    register_url = 'https://www.cqc.org.uk/provider/1-11874400532',
    evidence_url = 'https://goodbodyclinic.com/pages/about-us',
    covers_testing = true,
    scope_note = 'Registered for diagnostic and screening procedures.',
    checked_on = date '2026-12-31'
where provider_id = 'goodbody-clinic' and scheme = 'cqc';

alter table public.provider_accreditations enable trigger provider_accreditations_reach_tests;

-- The record must say what this file set out to make it say. A fresh database
-- has no providers and so no rows: the check then has nothing to look at.
do $$
declare
  v_wrong text;
begin
  select string_agg(a.provider_id || ' ' || a.scheme, ', ' order by a.provider_id, a.scheme) into v_wrong
  from public.provider_accreditations a
  where (a.provider_id, a.scheme, a.is_shown) in (
      ('london-health-company', 'cqc', false),
      ('lola-health', 'cqc', true),
      ('london-medical-laboratory', 'cqc', false),
      ('medichecks', 'ukas', false),
      ('medichecks', 'iso15189', false),
      ('medichecks', 'cqc', true),
      ('clinilabs', 'ukas', false),
      ('clinilabs', 'cqc', false),
      ('medical-diagnosis', 'ukas', false),
      ('medical-diagnosis', 'cqc', false),
      ('randox', 'ukas', false),
      ('randox', 'cqc', false),
      ('goodbody-clinic', 'cqc', false),
      ('goodbody-clinic', 'ukas', true),
      ('lola-health', 'ukas', true),
      ('london-health-company', 'ukas', true),
      ('london-medical-laboratory', 'ukas', true),
      ('sports-blood-tests', 'ukas', true),
      ('sports-blood-tests', 'cqc', true));
  if v_wrong is not null then
    raise exception 'The accreditation record does not match the register check of 31/12/2026: %', v_wrong;
  end if;
end $$;

-- Bring the three stored columns of provider_tests into line and move no date.
-- This block is the one in section 5 of migration 20261231100000, unchanged.
do $$
declare
  v_quiet text[];
  v_name text;
  v_before text;
  v_after text;
  v_rows bigint;
begin
  select coalesce(array_agg(t.tgname order by t.tgname), '{}') into v_quiet
  from pg_catalog.pg_trigger t
  where t.tgrelid = 'public.provider_tests'::regclass
    and not t.tgisinternal
    and t.tgenabled = 'O'
    and (t.tgtype & 1) = 1    -- for each row
    and (t.tgtype & 16) = 16  -- on update
    and t.tgname not like 'zz\_provider\_tests\_%';
  foreach v_name in array v_quiet loop
    execute format('alter table public.provider_tests disable trigger %I', v_name);
  end loop;

  select md5(coalesce(string_agg(t.id::text || '|' || coalesce(t.updated_at::text, '') || '|'
    || coalesce(t.scraped_at::text, '') || '|' || coalesce(t.last_validated_at::text, ''), ',' order by t.id), ''))
    into v_before
  from public.provider_tests t;

  v_rows := private.provider_tests_follow_accreditations(null);

  select md5(coalesce(string_agg(t.id::text || '|' || coalesce(t.updated_at::text, '') || '|'
    || coalesce(t.scraped_at::text, '') || '|' || coalesce(t.last_validated_at::text, ''), ',' order by t.id), ''))
    into v_after
  from public.provider_tests t;
  if v_after is distinct from v_before then
    raise exception 'The accreditation columns were corrected, but a date on provider_tests moved. Nothing was changed.';
  end if;

  foreach v_name in array v_quiet loop
    execute format('alter table public.provider_tests enable trigger %I', v_name);
  end loop;
  raise notice 'provider_tests: accreditation columns corrected on % rows', v_rows;
end $$;
