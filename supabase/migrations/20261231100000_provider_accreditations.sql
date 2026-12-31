-- One accreditation record for every provider.
--
-- What was wrong on 30/12/2026: three records said which provider holds UKAS,
-- CQC and ISO 15189, and they disagreed.
--   A. provider_metadata.accreditations: the research of 13 and 14 August 2026,
--      two free-text lines for each of the nine providers.
--   B. A table typed into the site's code, which the test cards read.
--   C. provider_tests.lab_ukas_accredited, lab_cqc_regulated and lab_iso15189,
--      one value on each test, which the tables and the test page read. Live,
--      on the 765 listed tests: all three true for eight providers (Clinilabs
--      on 134 of 139, empty on 5), and for EDGE true, empty, true on 12.
-- Record A says UKAS and ISO 15189 are claimed with no register match for
-- Goodbody Clinic, Lola Health and London Medical Laboratory, and holds no
-- line at all for London Health Company. Record C showed a badge for each.
--
-- What this adds: public.provider_accreditations, one row for a provider and a
-- scheme, with a status.
--   verified         matched to an entry in the public register. The row keeps
--                    the register reference and the date checked.
--   owner_confirmed  the owner signed it off. The row keeps the date.
--   claimed          the provider says so and no register match is held.
--   none             nothing is held.
-- A row also says who holds the accreditation (the provider or a laboratory),
-- whether that is a partner laboratory, where the register entry and the page
-- that ties the provider to the holder can be read, what the accreditation
-- covers, and, for CQC, whether the registration covers testing.
--
-- One rule decides a badge (is_shown): the status is verified, or it is
-- owner_confirmed and a reference is recorded; and a CQC registration covers
-- testing. Nothing else is shown anywhere. The three columns on provider_tests
-- stay and stop being a record of their own: the database writes them from
-- this table on every insert and update, so a sync can no longer set one, and
-- they change when a row of the record changes.
--
-- The 27 rows are record A as it stood on 30/12/2026, read with SELECT. No
-- status is raised, and nothing is taken from the register check of
-- 30/12/2026: its results come in a later migration.
--   * Where A keeps a register number and a date checked the row is verified.
--     Where A says "claimed" it is claimed.
--   * Medichecks CQC is claimed: A says "CQC registered" for three partner
--     laboratories and keeps no registration number.
--   * London Health Company CQC is claimed: A keeps a location number from the
--     provider's own price list, with no date checked.
--   * EDGE is claimed on all three: the owner signed it off on 07/11/2026 on
--     the provider's statement (migration 20261107150742, docs/edge-activation.md)
--     and no reference is recorded.
--   * covers_testing: A states it for Medichecks ("diagnostic & screening
--     procedures": true) and for Lola Health (a prescribing service, separate
--     from the blood test service: false). For the other seven A lists a CQC
--     registration without saying what it covers. They are seeded true, as A
--     records each as the registration of the provider's testing service.
--
-- Live rows changed when this runs (counted on 30/12/2026): 27 rows added to
-- provider_accreditations. On provider_tests, 485 of 953 rows change a flag
-- (436 of the 765 listed): Clinilabs 5 gain all three; Medichecks 206 lose
-- CQC; Goodbody Clinic 69, London Medical Laboratory 39 and EDGE 12 lose UKAS
-- and ISO 15189; Lola Health 108 and London Health Company 46 lose all three.
-- Nothing else on those rows changes: not updated_at, scraped_at or
-- last_validated_at, and no log or history row is written. The old values are
-- kept in private.accreditation_flags_before_20261231.
--
-- Safe to run twice. On an empty copy it adds the 27 rows and changes no test.
--
-- Undo:
--   drop trigger zz_provider_tests_accreditation_flags on public.provider_tests;
--   update public.provider_tests t
--     set lab_ukas_accredited = s.lab_ukas_accredited,
--         lab_cqc_regulated = s.lab_cqc_regulated, lab_iso15189 = s.lab_iso15189
--     from private.accreditation_flags_before_20261231 s where s.provider_test_id = t.id;
--   drop function public.admin_provider_accreditations();
--   drop table public.provider_accreditations;   -- after 20261231100200 is undone
--   drop function private.provider_tests_set_accreditation_flags(),
--     private.provider_accreditations_changed(),
--     private.provider_tests_follow_accreditations(text),
--     private.provider_accreditation_shown(text, text);

create schema if not exists private;

-- 1. The record ----------------------------------------------------------------
create table if not exists public.provider_accreditations (
  provider_id text not null references public.provider_metadata (slug) on update cascade,
  scheme text not null,
  status text not null,
  holder_name text,
  holder_is_partner boolean,
  reference text,
  register_url text,
  evidence_url text,
  scope_note text,
  covers_testing boolean,
  checked_on date,
  note text,
  is_shown boolean not null generated always as (
    (status = 'verified' or (status = 'owner_confirmed' and reference is not null))
    and (scheme <> 'cqc' or covers_testing is true)
  ) stored,
  constraint provider_accreditations_pkey primary key (provider_id, scheme),
  constraint provider_accreditations_scheme_check check (scheme in ('ukas', 'cqc', 'iso15189')),
  constraint provider_accreditations_status_check
    check (status in ('verified', 'owner_confirmed', 'claimed', 'none')),
  -- A verified row keeps its register reference, and both keep their date.
  constraint provider_accreditations_evidence_check check (
    (status <> 'verified' or (reference is not null and checked_on is not null))
    and (status <> 'owner_confirmed' or checked_on is not null)
  ),
  -- Empty is empty: a blank would count as a recorded reference.
  constraint provider_accreditations_no_blank_check check (
    (reference is null or btrim(reference) <> '')
    and (holder_name is null or btrim(holder_name) <> '')
    and (scope_note is null or btrim(scope_note) <> '')
  ),
  constraint provider_accreditations_address_check check (
    (register_url is null or register_url ~ '^https://[^[:space:]]+$')
    and (evidence_url is null or evidence_url ~ '^https://[^[:space:]]+$')
  )
);

comment on table public.provider_accreditations is
  'The one record of which provider holds UKAS, CQC and ISO 15189. One row for a provider and a scheme. Only a row with is_shown is shown on the site. provider_tests.lab_ukas_accredited, lab_cqc_regulated and lab_iso15189 and the same columns of unified_provider_tests are written from here.';
comment on column public.provider_accreditations.provider_id is
  'The provider, as provider_tests.provider_id and provider_metadata.slug name it.';
comment on column public.provider_accreditations.scheme is
  'ukas, cqc or iso15189.';
comment on column public.provider_accreditations.status is
  'verified: matched to an entry in the public register. owner_confirmed: the owner signed it off. claimed: the provider says so and no register match is held. none: nothing is held.';
comment on column public.provider_accreditations.holder_name is
  'Who holds it, as the register names them: the provider itself or a laboratory. Empty when not known.';
comment on column public.provider_accreditations.holder_is_partner is
  'True when the holder is a partner laboratory or clinic, false when it is the provider''s own. Empty when not stated.';
comment on column public.provider_accreditations.reference is
  'The register reference: a UKAS laboratory number or a CQC provider or location number. Required for verified. An owner_confirmed row is shown only with one.';
comment on column public.provider_accreditations.register_url is
  'The address of the entry in the public register. Empty until it has been read there.';
comment on column public.provider_accreditations.evidence_url is
  'The address of the page that ties the provider to the holder.';
comment on column public.provider_accreditations.scope_note is
  'What the accreditation or registration covers, in plain words.';
comment on column public.provider_accreditations.covers_testing is
  'For CQC: true when the registration covers diagnostic and screening procedures. A CQC row is shown only when this is true.';
comment on column public.provider_accreditations.checked_on is
  'The day the register or the provider''s statement was read, or the day the owner signed it off. Required for verified and owner_confirmed.';
comment on column public.provider_accreditations.note is
  'The research record in its own words. For admins only.';
comment on column public.provider_accreditations.is_shown is
  'The only rule that decides a badge: verified, or owner_confirmed with a reference recorded; and for CQC, the registration covers testing.';

alter table public.provider_accreditations enable row level security;
revoke all on public.provider_accreditations from public, anon, authenticated;
-- Visitors read what backs a badge, never the research notes.
grant select (provider_id, scheme, status, holder_name, holder_is_partner, reference, register_url,
    evidence_url, scope_note, covers_testing, checked_on, is_shown)
  on public.provider_accreditations to anon, authenticated;
grant select, insert, update, delete on public.provider_accreditations to service_role;

drop policy if exists "Anyone reads the accreditation shown on the site" on public.provider_accreditations;
create policy "Anyone reads the accreditation shown on the site"
  on public.provider_accreditations
  for select
  to anon, authenticated
  using (is_shown);

-- 2. The 27 rows, as record A stood on 30/12/2026 ---------------------------------
-- note is the line of provider_metadata.accreditations, word for word. The
-- holder and the partner flag are filled only where that line or the record's
-- legal name states them. A row is added only for a provider provider_metadata
-- lists, and never replaces one.
insert into public.provider_accreditations
  (provider_id, scheme, status, holder_name, holder_is_partner, reference, covers_testing, checked_on, note)
select v.provider_id, v.scheme, v.status, v.holder_name, v.holder_is_partner, v.reference,
  v.covers_testing, v.checked_on::date, v.note
from (values
  -- "in-house lab": the provider's own laboratory.
  ('clinilabs', 'ukas', 'verified', null, false, 'Lab No. 27641', null::boolean, '2026-08-13',
   'UKAS ISO 15189:2022 (Lab No. 27641, in-house lab — 41-42 Foley Street, London W1W 7TS)'),
  ('clinilabs', 'iso15189', 'verified', null, false, 'Lab No. 27641', null, '2026-08-13',
   'UKAS ISO 15189:2022 (Lab No. 27641, in-house lab — 41-42 Foley Street, London W1W 7TS)'),
  ('clinilabs', 'cqc', 'verified', null, null, 'Location ID 1-12815843796', true, '2026-08-13',
   'CQC (Location ID 1-12815843796 — registered 12 Oct 2022, not yet inspected)'),

  ('goodbody-clinic', 'ukas', 'claimed', null, null, null, null, '2026-08-14',
   'UKAS/ISO 15189 claimed sitewide but no lab ever named — unverified against UKAS''s own register (searched, no match)'),
  ('goodbody-clinic', 'iso15189', 'claimed', null, null, null, null, '2026-08-14',
   'UKAS/ISO 15189 claimed sitewide but no lab ever named — unverified against UKAS''s own register (searched, no match)'),
  ('goodbody-clinic', 'cqc', 'verified', null, null, 'Provider ID 1-11874400532, Location ID 1-12257123221', true, '2026-08-14',
   'CQC (Provider ID 1-11874400532, Location ID 1-12257123221 — Beckington, Somerset; registered 14 Jun 2022, not yet inspected)'),

  ('lola-health', 'ukas', 'claimed', null, null, null, null, '2026-08-13',
   'UKAS/ISO 15189 claimed for blood & urine tests only, but processing lab never named — unverified against UKAS''s own register (searched, no match)'),
  ('lola-health', 'iso15189', 'claimed', null, null, null, null, '2026-08-13',
   'UKAS/ISO 15189 claimed for blood & urine tests only, but processing lab never named — unverified against UKAS''s own register (searched, no match)'),
  -- The record states that the pending registration is not for the blood test service.
  ('lola-health', 'cqc', 'none', null, null, null, false, '2026-08-13',
   'CQC: not yet registered — Lola Health''s own T&Cs state a prescribing-service registration is still pending, separate from the core blood-test service'),

  -- Record A holds no UKAS or ISO 15189 line and no date checked for this provider.
  ('london-health-company', 'ukas', 'none', null, null, null, null, null, null),
  ('london-health-company', 'iso15189', 'none', null, null, null, null, null, null),
  ('london-health-company', 'cqc', 'claimed', null, null, 'Location ID 1-21620242165', true, null,
   'CQC (Location ID 1-21620242165)'),

  ('london-medical-laboratory', 'ukas', 'claimed', null, null, null, null, '2026-08-13',
   'UKAS/ISO 15189 claimed but contradicted — no matching organisation on UKAS''s register; CQC''s 2021/22 inspection report found ISO 15189 for blood tests still "in progress" at that time, no newer report exists'),
  ('london-medical-laboratory', 'iso15189', 'claimed', null, null, null, null, '2026-08-13',
   'UKAS/ISO 15189 claimed but contradicted — no matching organisation on UKAS''s register; CQC''s 2021/22 inspection report found ISO 15189 for blood tests still "in progress" at that time, no newer report exists'),
  ('london-medical-laboratory', 'cqc', 'verified', null, null, 'Location ID 1-4123098323, Certificate CRT1-4708702735', true, '2026-08-13',
   'CQC (Location ID 1-4123098323, Certificate CRT1-4708702735 — inspected 26 Nov 2021; second location 1-24889329196 registered Nov 2025, not yet inspected)'),

  ('medical-diagnosis', 'ukas', 'verified', null, false, 'Lab No. 8567', null, '2026-08-13',
   'UKAS ISO 15189:2022 (Lab No. 8567, in-house lab — Neasden, London; covers core biochemistry/haematology/immunology/serology panel, not unnamed referral-lab "specialist" tests)'),
  ('medical-diagnosis', 'iso15189', 'verified', null, false, 'Lab No. 8567', null, '2026-08-13',
   'UKAS ISO 15189:2022 (Lab No. 8567, in-house lab — Neasden, London; covers core biochemistry/haematology/immunology/serology panel, not unnamed referral-lab "specialist" tests)'),
  ('medical-diagnosis', 'cqc', 'verified', null, null, 'Location ID 1-322145621, Provider ID 1-197751605', true, '2026-08-13',
   'CQC (Location ID 1-322145621, Provider ID 1-197751605 — inspected 27 Sept 2022, inspected-not-rated)'),

  -- "via 3 named partner labs": the references are theirs, in the same order.
  ('medichecks', 'ukas', 'verified',
   'Eurofins Clinical Diagnostics UK Ltd, Inuvi Diagnostics Ltd, The Doctors Laboratory Ltd', true,
   '#9256, #10641, #9317', null, '2026-08-14',
   'UKAS ISO 15189:2022 — via 3 named partner labs (Eurofins Clinical Diagnostics UK Ltd #9256, Inuvi Diagnostics Ltd #10641, The Doctors Laboratory Ltd #9317); Medichecks.com Ltd itself holds no direct UKAS accreditation'),
  ('medichecks', 'iso15189', 'verified',
   'Eurofins Clinical Diagnostics UK Ltd, Inuvi Diagnostics Ltd, The Doctors Laboratory Ltd', true,
   '#9256, #10641, #9317', null, '2026-08-14',
   'UKAS ISO 15189:2022 — via 3 named partner labs (Eurofins Clinical Diagnostics UK Ltd #9256, Inuvi Diagnostics Ltd #10641, The Doctors Laboratory Ltd #9317); Medichecks.com Ltd itself holds no direct UKAS accreditation'),
  -- Record A keeps no registration number for the three laboratories.
  ('medichecks', 'cqc', 'claimed',
   'Eurofins Clinical Diagnostics UK Ltd, Inuvi Diagnostics Ltd, The Doctors Laboratory Ltd', true,
   null, true, '2026-08-14',
   'CQC registered — same 3 partner labs, diagnostic & screening procedures; none inspected/rated yet'),

  -- The record's legal name gives this company as Randox's own laboratory.
  ('randox', 'ukas', 'verified', 'Randox Clinical Laboratory Services Ltd', false, 'Lab ID 9329', null, '2026-08-13',
   'UKAS ISO 15189:2022 (Lab ID 9329, Randox Clinical Laboratory Services Ltd — Antrim/Warrington/Dublin/London sites; Randox''s own site still cites the outdated 2012 revision)'),
  ('randox', 'iso15189', 'verified', 'Randox Clinical Laboratory Services Ltd', false, 'Lab ID 9329', null, '2026-08-13',
   'UKAS ISO 15189:2022 (Lab ID 9329, Randox Clinical Laboratory Services Ltd — Antrim/Warrington/Dublin/London sites; Randox''s own site still cites the outdated 2012 revision)'),
  ('randox', 'cqc', 'verified', 'Randox Health London Ltd', false, 'Provider ID 1-2087566821', true, '2026-08-13',
   'CQC (Provider ID 1-2087566821, Randox Health London Ltd — England clinics only; Liverpool rated Good, Kensington & Manchester registered but not yet inspected)'),

  -- Claimed, not owner_confirmed: the sign-off of 07/11/2026 rests on the
  -- provider's statement and no reference is recorded. The statement was read
  -- on 29/12/2026 (migration 20261229150300).
  ('sports-blood-tests', 'ukas', 'claimed', null, null, null, null, '2026-12-29',
   'UKAS ISO 15189: EDGE states that every laboratory it works with holds it, and names none, so it has not been checked against the UKAS register. The owner signed it off on 07/11/2026 on the provider''s statement; no reference is recorded.'),
  ('sports-blood-tests', 'iso15189', 'claimed', null, null, null, null, '2026-12-29',
   'UKAS ISO 15189: EDGE states that every laboratory it works with holds it, and names none, so it has not been checked against the UKAS register. The owner signed it off on 07/11/2026 on the provider''s statement; no reference is recorded.'),
  ('sports-blood-tests', 'cqc', 'claimed', null, true, null, true, '2026-11-07',
   'CQC: partner clinics recorded as CQC-regulated by myhealth checkup on 07/11/2026, no registration number held. The owner signed it off on 07/11/2026 on the provider''s statement; no reference is recorded.')
) as v (provider_id, scheme, status, holder_name, holder_is_partner, reference, covers_testing, checked_on, note)
join public.provider_metadata pm on pm.slug = v.provider_id
on conflict (provider_id, scheme) do nothing;

-- 3. The flag for one provider and scheme ---------------------------------------
-- True or empty, never false: an empty flag says nothing about the provider.
-- plpgsql, so each session plans the lookup once: it runs for every test written.
create or replace function private.provider_accreditation_shown(p_provider_id text, p_scheme text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  return (
    select true
    from public.provider_accreditations a
    where a.provider_id = p_provider_id
      and a.scheme = p_scheme
      and a.is_shown
  );
end;
$$;
revoke all on function private.provider_accreditation_shown(text, text) from public, anon, authenticated;
grant execute on function private.provider_accreditation_shown(text, text) to service_role;
comment on function private.provider_accreditation_shown(text, text) is
  'True when the record shows this scheme for this provider (is_shown), otherwise empty. The flags of provider_tests and of unified_provider_tests come from here.';

-- 4. The three columns on provider_tests follow the record ------------------------
create or replace function private.provider_tests_set_accreditation_flags()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.lab_ukas_accredited := private.provider_accreditation_shown(new.provider_id, 'ukas');
  new.lab_cqc_regulated := private.provider_accreditation_shown(new.provider_id, 'cqc');
  new.lab_iso15189 := private.provider_accreditation_shown(new.provider_id, 'iso15189');
  return new;
end;
$$;
revoke all on function private.provider_tests_set_accreditation_flags() from public, anon, authenticated;
comment on function private.provider_tests_set_accreditation_flags() is
  'Row trigger on provider_tests: writes the three accreditation columns from provider_accreditations, whatever the writer sent.';

-- zz: after every other BEFORE trigger, so it reads the row as it will be stored.
drop trigger if exists zz_provider_tests_accreditation_flags on public.provider_tests;
create trigger zz_provider_tests_accreditation_flags
  before insert or update on public.provider_tests
  for each row execute function private.provider_tests_set_accreditation_flags();

create or replace function private.provider_tests_follow_accreditations(p_provider_id text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows bigint;
begin
  update public.provider_tests t
  set lab_ukas_accredited = s.ukas,
      lab_cqc_regulated = s.cqc,
      lab_iso15189 = s.iso15189
  from (
    select p.provider_id,
      private.provider_accreditation_shown(p.provider_id, 'ukas') as ukas,
      private.provider_accreditation_shown(p.provider_id, 'cqc') as cqc,
      private.provider_accreditation_shown(p.provider_id, 'iso15189') as iso15189
    from (
      select distinct pt.provider_id
      from public.provider_tests pt
      where p_provider_id is null or pt.provider_id = p_provider_id
    ) p
  ) s
  where t.provider_id = s.provider_id
    and (t.lab_ukas_accredited, t.lab_cqc_regulated, t.lab_iso15189)
      is distinct from (s.ukas, s.cqc, s.iso15189);
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
revoke all on function private.provider_tests_follow_accreditations(text) from public, anon, authenticated;
comment on function private.provider_tests_follow_accreditations(text) is
  'Writes the three accreditation columns of provider_tests from provider_accreditations, for one provider or for all, and touches only the rows that differ. Returns how many it changed.';

create or replace function private.provider_accreditations_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' then
    perform private.provider_tests_follow_accreditations(null);
    return null;
  end if;
  if tg_op <> 'INSERT' then
    perform private.provider_tests_follow_accreditations(old.provider_id);
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.provider_id is distinct from old.provider_id) then
    perform private.provider_tests_follow_accreditations(new.provider_id);
  end if;
  return null;
end;
$$;
revoke all on function private.provider_accreditations_changed() from public, anon, authenticated;
comment on function private.provider_accreditations_changed() is
  'Trigger on provider_accreditations: a changed status reaches the tests of that provider in the same transaction.';

drop trigger if exists provider_accreditations_reach_tests on public.provider_accreditations;
create trigger provider_accreditations_reach_tests
  after insert or update or delete on public.provider_accreditations
  for each row execute function private.provider_accreditations_changed();
drop trigger if exists provider_accreditations_reach_tests_truncate on public.provider_accreditations;
create trigger provider_accreditations_reach_tests_truncate
  after truncate on public.provider_accreditations
  for each statement execute function private.provider_accreditations_changed();

-- 5. Bring the stored columns into line, and change nothing else -------------------
create table if not exists private.accreditation_flags_before_20261231 (
  provider_test_id uuid primary key,
  lab_ukas_accredited boolean,
  lab_cqc_regulated boolean,
  lab_iso15189 boolean,
  recorded_at timestamptz not null default now()
);
alter table private.accreditation_flags_before_20261231 enable row level security;
revoke all on private.accreditation_flags_before_20261231 from public, anon, authenticated;
comment on table private.accreditation_flags_before_20261231 is
  'The three accreditation columns of provider_tests as they stood before migration 20261231100000 wrote them from provider_accreditations. Kept so the change can be undone.';

insert into private.accreditation_flags_before_20261231
  (provider_test_id, lab_ukas_accredited, lab_cqc_regulated, lab_iso15189)
select t.id, t.lab_ukas_accredited, t.lab_cqc_regulated, t.lab_iso15189
from public.provider_tests t
where (t.lab_ukas_accredited, t.lab_cqc_regulated, t.lab_iso15189) is distinct from (
  private.provider_accreditation_shown(t.provider_id, 'ukas'),
  private.provider_accreditation_shown(t.provider_id, 'cqc'),
  private.provider_accreditation_shown(t.provider_id, 'iso15189'))
on conflict (provider_test_id) do nothing;

-- The row triggers of provider_tests move updated_at (the sitemap's date) and
-- can write log rows. This correction is not a change to a test, so they are
-- switched off for this one statement and back on, in one block: if anything
-- fails, all of it is undone. Only postgres, the table's owner, can do this.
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

-- 6. What an admin reads --------------------------------------------------------
-- Every provider and scheme, with or without a row, so a gap shows as a gap.
create or replace function public.admin_provider_accreditations()
returns table (
  provider_id text,
  provider_name text,
  scheme text,
  status text,
  holder_name text,
  holder_is_partner boolean,
  reference text,
  register_url text,
  evidence_url text,
  scope_note text,
  covers_testing boolean,
  checked_on date,
  note text,
  research_source text,
  is_shown boolean,
  listed_tests bigint
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
#variable_conflict use_column
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;

  return query
  with providers as (
    select pm.slug as id from public.provider_metadata pm where pm.slug is not null
    union
    select a.provider_id from public.provider_accreditations a
    union
    select t.provider_id from public.provider_tests t where t.is_active
  ), listed as (
    select t.provider_id as id, count(*) as tests
    from public.provider_tests t
    where t.is_active
    group by t.provider_id
  )
  select p.id, coalesce(pm.provider_name, p.id), s.scheme, a.status, a.holder_name, a.holder_is_partner,
    a.reference, a.register_url, a.evidence_url, a.scope_note, a.covers_testing, a.checked_on, a.note,
    pm.metadata ->> 'accreditation_research_source', coalesce(a.is_shown, false), coalesce(l.tests, 0)
  from providers p
  cross join (values ('ukas', 1), ('iso15189', 2), ('cqc', 3)) as s (scheme, ord)
  left join public.provider_accreditations a on a.provider_id = p.id and a.scheme = s.scheme
  left join public.provider_metadata pm on pm.slug = p.id
  left join listed l on l.id = p.id
  order by coalesce(pm.provider_name, p.id), s.ord;
end;
$function$;
revoke execute on function public.admin_provider_accreditations() from public, anon;
grant execute on function public.admin_provider_accreditations() to authenticated, service_role;
comment on function public.admin_provider_accreditations() is
  'For Crux Control: the accreditation record, one row for every provider and scheme, with what backs it and how many tests the provider lists. status is empty when the record holds no row. Admin role and two-step sign-in required.';
