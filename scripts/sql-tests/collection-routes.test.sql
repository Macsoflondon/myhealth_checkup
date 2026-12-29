-- Assertions for 20261229130000_collection_routes_and_fees.sql. Each check
-- raises on failure. :fixture is src/lib/__tests__/fixtures/collection-routes.json.
create temporary table fixture as
select t.value as test from jsonb_array_elements(:'fixture'::jsonb -> 'tests') t;

do $$
declare
  v_rows integer;
  v_bad text;
begin
  select count(*) into v_rows from public.unified_provider_tests;
  if v_rows <> (select count(*) from fixture) then
    raise exception 'FAIL: the listing holds % rows', v_rows;
  end if;
  raise notice 'ok: % tests listed, one row each', v_rows;

  select string_agg(format('%s: %s', u.test_name, d.key), '; ') into v_bad
  from fixture f
  join public.unified_provider_tests u on u.id = (f.test #>> '{before,id}')::uuid
  cross join lateral jsonb_each(f.test -> 'view') d
  where to_jsonb(u) -> d.key is distinct from d.value;
  if v_bad is not null then raise exception 'FAIL: listing differs: %', v_bad; end if;
  raise notice 'ok: cheapest route, fee, review and total match every real test';

  select string_agg(format('%s: %s', t.test_name, d.key), '; ') into v_bad
  from fixture f
  join public.provider_tests t on t.id = (f.test #>> '{before,id}')::uuid
  cross join lateral jsonb_each(f.test -> 'corrected') d
  where to_jsonb(t) -> d.key is distinct from d.value;
  if v_bad is not null then raise exception 'FAIL: stored data differs: %', v_bad; end if;
  raise notice 'ok: stored collection data corrected';

  -- The provider's own cheapest price is the price listed.
  select string_agg(u.test_name, '; ') into v_bad
  from fixture f
  join public.unified_provider_tests u on u.id = (f.test #>> '{before,id}')::uuid
  where u.total_expected_cost is distinct from coalesce(
    (select min(p.value::text::numeric) from jsonb_each(f.test -> 'provider_prices') p where jsonb_typeof(p.value) = 'number'),
    u.price);
  if v_bad is not null then raise exception 'FAIL: not the provider''s cheapest price: %', v_bad; end if;
  raise notice 'ok: the listed total is the provider''s own cheapest price';

  select string_agg(a.test_name, '; ') into v_bad
  from public.api_v1_tests a join public.unified_provider_tests u using (id)
  where (a.total_expected_cost_gbp, a.collection_fee_type, a.collection_fee_gbp)
    is distinct from (u.total_expected_cost, u.collection_fee_type, u.collection_fee_amount);
  if v_bad is not null then raise exception 'FAIL: the public API differs from the site: %', v_bad; end if;
  raise notice 'ok: the public API quotes the same total and fee';
end $$;

-- A row that says nothing claims nothing.
insert into public.provider_tests (id, provider_id, provider_test_id, test_name, price, sample_type, clinic_visit_available, home_kit_available, collection_fee_type, clinic_phlebotomy_cost, is_addon)
values
  ('00000000-0000-4000-8000-000000000001', 'medichecks', 'x1', 'Unknown collection', 40, 'Blood', default, default, null, default, false),
  ('00000000-0000-4000-8000-000000000002', 'clinilabs', 'x2', 'Semen analysis', 120, 'Semen', true, false, null, null, false),
  ('00000000-0000-4000-8000-000000000003', 'clinilabs', 'x3', 'Hair test', 80, 'Hair', true, false, null, null, false),
  ('00000000-0000-4000-8000-000000000004', 'goodbody-clinic', 'x4', 'Clinic price not known', 60, 'Venous blood', true, false, null, null, false),
  ('00000000-0000-4000-8000-000000000005', 'new-provider', 'x5', 'No rule at all', 50, 'Venous', true, true, null, null, false),
  ('00000000-0000-4000-8000-000000000006', 'medichecks', 'x6', 'No price', null, 'Blood', true, false, null, null, false),
  -- As the Clinilabs sync adds them: the sample from the title, no fee stated.
  ('00000000-0000-4000-8000-000000000007', 'clinilabs', 'x7', 'New urine test', 45, 'Urine', true, false, null, null, false),
  ('00000000-0000-4000-8000-000000000008', 'clinilabs', 'x8', 'New stool test', 55, 'Stool', true, false, null, null, false);
select cache.refresh_unified_provider_tests();
do $$
declare
  v_bad text;
begin
  if exists (
    select 1 from public.provider_tests
    where id = '00000000-0000-4000-8000-000000000001'
      and (home_kit_available is not null or clinic_visit_available is not null or clinic_phlebotomy_cost is not null)
  ) then raise exception 'FAIL: a new row still claims a route or a free blood draw'; end if;
  raise notice 'ok: a new row claims no home kit and no free blood draw';

  select string_agg(test_name || ' ' || coalesce(collection_fee_type, 'null') || ' ' || coalesce(total_expected_cost::text, 'null'), '; ') into v_bad
  from public.unified_provider_tests
  where id::text like '00000000-0000-4000-8000-00000000000_'
    and (collection_fee_type, total_expected_cost, sample_type) is distinct from (
      case test_name when 'No price' then 'fixed' end,
      case test_name when 'Unknown collection' then 40 when 'Semen analysis' then 120 when 'Hair test' then 80
        when 'Clinic price not known' then 60 when 'No rule at all' then 50
        when 'New urine test' then 45 when 'New stool test' then 55 end,
      case test_name when 'Semen analysis' then 'semen' when 'Hair test' then 'other'
        when 'New urine test' then 'urine' when 'New stool test' then 'stool' else 'venous' end);
  if v_bad is not null then raise exception 'FAIL: unknown fees: %', v_bad; end if;
  raise notice 'ok: an unknown fee or price stays unknown, and no blood-draw fee reaches another sample';
end $$;

set role anon;
do $$
begin
  if (select count(*) from public.unified_provider_tests) = 0 then
    raise exception 'FAIL: visitors cannot read the listing';
  end if;
  begin
    perform 1 from private.collection_data_before_20261229;
    raise exception 'FAIL: visitors can read the old values';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok: visitors read the listing and not the old values';
end $$;
reset role;

do $$
begin
  raise notice 'ALL PASSED';
end $$;
