-- What the public API views show of a provider's accreditation and a test's
-- stock (migration 20270102174353). Run by run-provider-record.sh after its own
-- checks, on the same database. Raises on the first wrong answer.
create function public.api_check(p_ok boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'FAIL: %', p_label; end if;
  raise notice 'ok: %', p_label;
end $$;

select api_check(
  (select count(*) > 0 and bool_and(p.accreditations = coalesce((
     select jsonb_agg(jsonb_build_object(
       'scheme', r.scheme, 'holder_name', r.holder_name, 'holder_is_partner', r.holder_is_partner,
       'reference', r.reference, 'register_url', r.register_url, 'evidence_url', r.evidence_url,
       'scope', r.scope_note, 'checked_on', r.checked_on) order by r.scheme)
     from public.provider_accreditations r where r.provider_id = p.id and r.is_shown), '[]'::jsonb))
   from public.api_v1_providers p),
  'each provider lists exactly the shown rows of the record');
select api_check(
  not exists (
    select 1 from public.api_v1_providers p, public.provider_accreditations r
    where r.provider_id = p.id and r.note is not null and position(r.note in p::text) > 0)
  and not exists (select 1 from public.api_v1_providers p where p::text ~* 'claimed|contradicted|owner signed')
  and not exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'api_v1_providers' and c.column_name ~ 'note'),
  'no research note reaches the public view');

-- The date is the oldest check behind the list, never the newest.
update public.provider_accreditations set checked_on = date '2026-01-02' where provider_id = 'clinilabs' and scheme = 'cqc';
select api_check(
  (select p.accreditation_checked_on = date '2026-01-02' from public.api_v1_providers p where p.id = 'clinilabs')
  and (select count(*) > 1 from public.provider_accreditations where provider_id = 'clinilabs' and is_shown and checked_on > date '2026-01-02'),
  'the date beside the list is the oldest check behind it');

-- A row that stops being shown leaves at once.
update public.provider_accreditations set covers_testing = false where provider_id = 'clinilabs' and scheme = 'cqc';
select api_check(
  not exists (
    select 1 from public.api_v1_providers p, jsonb_array_elements(p.accreditations) a
    where p.id = 'clinilabs' and a ->> 'scheme' = 'cqc'),
  'a registration that does not cover testing is not listed');

update public.provider_accreditations set status = 'claimed' where provider_id = 'clinilabs';
select api_check(
  (select p.accreditations = '[]'::jsonb and p.accreditation_checked_on is null
   from public.api_v1_providers p where p.id = 'clinilabs'),
  'a provider with nothing shown has an empty list and no date');

select api_check(
  (select count(*) > 0 and bool_and(a.in_stock is not distinct from u.in_stock)
   from public.api_v1_tests a join public.unified_provider_tests u using (id)),
  'every test carries the listing''s stock');
insert into public.biomarker_hub (id, name, status) values ('00000000-0000-4000-8000-000000000001', 'Ferritin', 'active');
insert into public.provider_test_biomarkers (provider_test_id, biomarker_id)
select a.id, '00000000-0000-4000-8000-000000000001' from public.api_v1_tests a;
select api_check(
  (select count(*) = (select count(*) from public.api_v1_tests) and bool_and(o.in_stock is not distinct from t.in_stock)
   from public.api_v1_biomarker_offers o join public.api_v1_tests t on t.id = o.test_id),
  'every biomarker offer carries its test''s stock');

select api_check(
  not has_table_privilege('anon', 'public.api_v1_providers', 'select')
  and not has_table_privilege('authenticated', 'public.api_v1_providers', 'select')
  and not has_table_privilege('anon', 'public.api_v1_tests', 'select')
  and has_table_privilege('service_role', 'public.api_v1_providers', 'select')
  and has_table_privilege('service_role', 'public.api_v1_tests', 'select')
  and has_table_privilege('service_role', 'public.api_v1_biomarker_offers', 'select'),
  'only the API''s own role reads the views');
set role service_role;
select api_check(
  (select count(*) > 0 from public.api_v1_providers), 'the API''s role can read the providers through the view');
reset role;

do $$ begin raise notice 'ALL PASSED'; end $$;
