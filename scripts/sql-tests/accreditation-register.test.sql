-- What the register check of 31/12/2026 left (migration 20270102130503).
-- Run by run-provider-record.sh, which runs the migration twice first and keeps
-- the dates of every test in register_before. Raises on the first wrong answer.
do $$
declare
  v_bad text;
begin
  -- The scheme, whether a badge shows, and the reference behind it, for the
  -- rows the register check wrote. Read from both registers on 31/12/2026.
  select string_agg(format('%s %s: %s, shown %s, %s', w.provider_id, w.scheme, a.status, a.is_shown, a.reference), '; ')
    into v_bad
  from (values
    ('clinilabs', 'ukas', true, 'Lab No. 27641'),
    ('clinilabs', 'iso15189', true, 'Lab No. 27641'),
    ('clinilabs', 'cqc', true, 'Provider ID 1-12404544065, Location ID 1-12815843796'),
    ('goodbody-clinic', 'cqc', true, 'Provider ID 1-11874400532, Location ID 1-12257123221'),
    ('lola-health', 'cqc', false, 'Provider ID 1-26019254770'),
    ('london-health-company', 'cqc', true, 'Provider ID 1-18901361355, Location ID 1-21620242165'),
    ('london-medical-laboratory', 'cqc', true, 'Provider ID 1-21677335073, Location ID 1-24889329196'),
    ('medical-diagnosis', 'ukas', true, 'Lab No. 8567'),
    ('medical-diagnosis', 'iso15189', true, 'Lab No. 8567'),
    ('medical-diagnosis', 'cqc', true, 'Location ID 1-322145621, Provider ID 1-197751605'),
    ('medichecks', 'ukas', true, 'Lab No. 10641'),
    ('medichecks', 'iso15189', true, 'Lab No. 10641'),
    ('randox', 'ukas', true, 'Lab ID 9329'),
    ('randox', 'iso15189', true, 'Lab ID 9329'),
    ('randox', 'cqc', true, 'Provider ID 1-2087566821')
  ) w (provider_id, scheme, shown, reference)
  left join public.provider_accreditations a using (provider_id, scheme)
  where (a.status, a.is_shown, a.reference, a.checked_on)
      is distinct from ('verified', w.shown, w.reference, date '2026-12-31')
    -- "Uses a UKAS-accredited partner laboratory": Medichecks alone.
    or a.holder_is_partner is distinct from (w.provider_id = 'medichecks')
    or a.holder_name is null or a.scope_note is null
    or a.register_url is null or a.evidence_url is null
    -- The register number of the address is the one in the reference.
    or position(substring(a.register_url from '(1-[0-9]+|[0-9]{4,5})') in a.reference) = 0;
  if v_bad is not null then raise exception 'FAIL: the record differs from the register check: %', v_bad; end if;
  raise notice 'ok: 15 rows are verified, each with its reference, holder, scope, register entry, evidence page and date';

  select string_agg(a.provider_id || ' ' || a.scheme, '; ') into v_bad
  from public.provider_accreditations a
  where a.is_shown and a.checked_on is distinct from date '2026-12-31';
  if v_bad is not null then raise exception 'FAIL: shown and not in the register check: %', v_bad; end if;
  raise notice 'ok: nothing the register check did not confirm is shown';

  if exists (select 1 from public.provider_tests where provider_id = 'lola-health' and lab_cqc_regulated is not null)
    or exists (select 1 from public.unified_provider_tests where provider_id = 'lola-health' and lab_cqc_regulated is not null)
    or not exists (select 1 from public.unified_provider_tests where provider_id = 'lola-health')
    or exists (select 1 from public.provider_tests where provider_id = 'london-health-company' and lab_cqc_regulated is not true)
    or exists (select 1 from public.unified_provider_tests where provider_id = 'london-health-company' and lab_cqc_regulated is not true)
    or not exists (select 1 from public.unified_provider_tests where provider_id = 'london-health-company')
  then
    raise exception 'FAIL: the tests do not follow the register check';
  end if;
  raise notice 'ok: Lola Health''s registration, which leaves testing out, shows no badge, and London Health Company''s does';

  if exists (
      select 1 from public.register_before b join public.provider_tests t using (id)
      where b.updated_at is distinct from t.updated_at)
    or exists (
      select 1 from pg_trigger
      where tgrelid in ('public.provider_tests'::regclass, 'public.provider_accreditations'::regclass)
        and not tgisinternal and tgenabled <> 'O')
  then
    raise exception 'FAIL: a date moved, or a trigger stayed off';
  end if;
  raise notice 'ok: no date of a test moved, and every trigger is on again';
  raise notice 'ALL PASSED';
end $$;
