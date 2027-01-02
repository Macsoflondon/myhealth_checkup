-- Scenarios for 20270102174340 to 20270102174342, run by run-sync-listing.sh
-- after the three files have run twice on the listing it built.
\set ON_ERROR_STOP on

create function pg_temp.listed(p_name text) returns public.unified_provider_tests language sql as
$$ select u from public.unified_provider_tests u where u.test_name = p_name $$;

do $$
declare
  v_cols text[];
  v_n bigint;
begin
  -- 1. The live pages read the listing's columns by name and place.
  select array_agg(a.attname::text order by a.attnum) into v_cols
  from pg_attribute a
  where a.attrelid = 'public.unified_provider_tests'::regclass and a.attnum > 0 and not a.attisdropped;
  if v_cols[1:39] is distinct from (select array_agg(c.attname order by c.attnum) from public.synced_columns c)
    or v_cols[40:] is distinct from array['biomarker_count_qualifier', 'measurement_type', 'food_count', 'panel_label'] then
    raise exception 'FAIL: the columns are %', v_cols;
  end if;
  select count(*) into v_n
  from public.synced_columns b
  join pg_attribute a on a.attrelid = 'public.unified_provider_tests'::regclass and a.attnum = b.attnum
  where format_type(a.atttypid, a.atttypmod) <> b.type;
  if v_n > 0 then raise exception 'FAIL: % columns changed type', v_n; end if;
  raise notice 'ok: the 39 columns keep their name, place and type, and four are added at the end';

  -- 2. Values: only a sample type that was guessed from "Blood" may move.
  select count(*) into v_n
  from public.synced_before b
  full join public.unified_provider_tests u on u.id = b.id
  where b.id is null or u.id is null
     or (b.j - 'sample_type') is distinct from
        (to_jsonb(u) - array['sample_type', 'biomarker_count_qualifier', 'measurement_type', 'food_count', 'panel_label']);
  if v_n > 0 then raise exception 'FAIL: % rows changed another column, entered or left', v_n; end if;
  select count(*) into v_n
  from public.synced_before b join public.unified_provider_tests u on u.id = b.id
  where b.j ->> 'sample_type' is distinct from u.sample_type and btrim(lower(u.sample_type_raw)) <> 'blood';
  if v_n > 0 then raise exception 'FAIL: % sample types moved that did not say "Blood"', v_n; end if;
  raise notice 'ok: no other value changed on any of the % tests', (select count(*) from public.synced_before);
end $$;

-- 3. "Blood" alone.
insert into public.provider_tests (provider_id, provider_test_id, test_name, price, is_active, sample_type,
  home_kit_available, clinic_visit_available, home_phlebotomy_option, clinic_phlebotomy_cost)
values
  ('medichecks', 'sl-1', 'kit and draw', 49, true, 'Blood', true, true, true, 35),
  ('medichecks', 'sl-2', 'kit only', 49, true, ' blood ', true, false, false, null),
  ('medichecks', 'sl-3', 'draw only', 49, true, 'Blood sample', false, true, true, 35),
  ('medichecks', 'sl-4', 'nurse only', 49, true, 'Blood', false, false, true, null),
  ('medichecks', 'sl-5', 'nothing said', 49, true, 'Blood', null, null, null, null),
  ('medichecks', 'sl-6', 'as the sync stores it', 49, true, 'Finger-prick or venous', true, true, true, 35),
  ('medichecks', 'sl-7', 'venous blood', 49, true, 'Venous blood', true, true, true, 35),
  ('medical-diagnosis', 'sl-8', 'page states the fee', 100, true, 'Blood', false, true, false, 24),
  ('medical-diagnosis', 'sl-9', 'page is silent', 100, true, 'Blood', false, true, false, null),
  ('medical-diagnosis', 'sl-10', 'page states another fee', 100, true, 'Blood', false, true, false, 30),
  ('medical-diagnosis', 'sl-11', 'a swab', 100, true, 'Swab', false, true, false, null);
insert into public.provider_tests (provider_id, provider_test_id, test_name, price, is_active, sample_type,
  home_kit_available, clinic_visit_available, biomarker_count, biomarker_count_qualifier, measurement_type, food_count)
values
  ('randox', 'sl-12', 'up to', 416, true, 'Venous', false, true, 150, 'up to', 'biomarkers', null),
  ('goodbody-clinic', 'sl-13', 'foods', 179, true, 'Finger-prick', true, false, null, null, 'foods_and_drinks', 200);
-- Lists that name a panel. The number counts the entries, or what is inside.
insert into public.provider_tests (provider_id, provider_test_id, test_name, price, is_active, sample_type,
  clinic_visit_available, biomarker_count, biomarkers_list)
values
  ('medical-diagnosis', 'sl-14', 'panel among many', 100, true, 'Blood', true, 5,
    '["Full Blood Count", "Ferritin", "Iron", "Vitamin B12", "Folate"]'),
  ('medical-diagnosis', 'sl-15', 'panel among few', 100, true, 'Blood', true, 2,
    '[{"value": "Full Blood Count (FBC) + Differential"}, {"value": " ESR "}]'),
  ('medical-diagnosis', 'sl-16', 'panel counted inside', 100, true, 'Blood', true, 18,
    '["Full Blood Count", "Ferritin", "Iron", "Vitamin B12", "Folate"]'),
  ('medical-diagnosis', 'sl-17', 'no panel', 100, true, 'Blood', true, 5,
    '["Haemoglobin", "Ferritin", "Iron", "Vitamin B12", "Folate"]'),
  ('medical-diagnosis', 'sl-18', 'no list', 100, true, 'Blood', true, 5, null);
select cache.refresh_unified_provider_tests(true);

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('kit and draw', 'multiple'), ('kit only', null), ('draw only', 'venous'), ('nurse only', 'venous'),
      ('nothing said', null), ('as the sync stores it', 'multiple'), ('venous blood', 'venous')
    ) as v (name, expected)
  loop
    if (pg_temp.listed(r.name)).sample_type is distinct from r.expected then
      raise exception 'FAIL: % shows %', r.name, (pg_temp.listed(r.name)).sample_type;
    end if;
  end loop;
  raise notice 'ok: "Blood" is venous only where a clinic or nurse draw is the one way, and never a guess';

  -- What a test costs does not depend on how its blood is worded.
  if (pg_temp.listed('kit and draw')).total_expected_cost is distinct from (pg_temp.listed('as the sync stores it')).total_expected_cost
    or (pg_temp.listed('kit only')).total_expected_cost <> 49 then
    raise exception 'FAIL: a total moved with the sample wording';
  end if;
  raise notice 'ok: no total depends on the wording';

  for r in
    select * from (values
      ('page states the fee', 'fixed', 24.00, 124.00), ('page is silent', 'varies', null, 100.00),
      ('page states another fee', 'fixed', 30.00, 130.00), ('a swab', null, null, 100.00)
    ) as v (name, fee_type, fee, total)
  loop
    if ((pg_temp.listed(r.name)).collection_fee_type, (pg_temp.listed(r.name)).collection_fee_amount,
        (pg_temp.listed(r.name)).total_expected_cost) is distinct from (r.fee_type, r.fee, r.total) then
      raise exception 'FAIL: % shows % % %', r.name, (pg_temp.listed(r.name)).collection_fee_type,
        (pg_temp.listed(r.name)).collection_fee_amount, (pg_temp.listed(r.name)).total_expected_cost;
    end if;
    if (select t.total_expected_cost from public.provider_tests t where t.test_name = r.name) <> r.total then
      raise exception 'FAIL: % stores another total than it shows', r.name;
    end if;
  end loop;
  if (pg_temp.listed('page is silent')).collection_fee_note not like 'The provider does not state what it charges%'
    or (pg_temp.listed('page states the fee')).collection_fee_note not like 'Medical Diagnosis list a £24%' then
    raise exception 'FAIL: the fee notes are wrong';
  end if;
  raise notice 'ok: a Medical Diagnosis fee is the one its page states, and a silent page says it is not stated';

  if ((pg_temp.listed('up to')).biomarker_count, (pg_temp.listed('up to')).biomarker_count_qualifier) is distinct from (150, 'up to'::text)
    or ((pg_temp.listed('foods')).biomarker_count, (pg_temp.listed('foods')).food_count, (pg_temp.listed('foods')).measurement_type)
      is distinct from (null::integer, 200, 'foods_and_drinks'::text) then
    raise exception 'FAIL: the count wording did not reach the listing';
  end if;
  raise notice 'ok: the word beside a count and a number of foods reach the listing';

  for r in
    select * from (values
      ('panel among many', '5 tests listed, including 1 panel'),
      ('panel among few', 'Full Blood Count (FBC) + Differential + ESR'),
      ('panel counted inside', null), ('no panel', null), ('no list', null), ('up to', null)
    ) as v (name, expected)
  loop
    if (pg_temp.listed(r.name)).panel_label is distinct from r.expected then
      raise exception 'FAIL: % has the panel words %', r.name, (pg_temp.listed(r.name)).panel_label;
    end if;
  end loop;
  raise notice 'ok: a list that names a panel is worded in the listing, and a number above its entries stands';

  -- A list that changes is worded again at the next refresh.
  update public.provider_tests set biomarkers_list = '["Haemoglobin", "Ferritin", "Iron", "Vitamin B12", "Folate"]'
  where test_name = 'panel among many';
  perform cache.refresh_unified_provider_tests(true);
  if (pg_temp.listed('panel among many')).panel_label is not null then
    raise exception 'FAIL: the panel words stayed after the list changed';
  end if;
  raise notice 'ok: the words follow the list';
end $$;

-- 3b. The database and the site read a list the same way: both answer the
-- cases in src/lib/__tests__/fixtures/panel-wording.json (panel-wording.test.ts).
-- A block cannot read a psql variable, so the cases go in through a setting.
select set_config('test.panel_cases', :'panel_cases', false) is not null as cases_loaded \gset
do $$
declare
  v_cases jsonb := current_setting('test.panel_cases')::jsonb;
  v_n bigint;
  v_bad text;
begin
  select count(*), min(e.value ->> 'name') filter (
    where private.is_panel_entry(e.value ->> 'name') is distinct from (e.value ->> 'panel')::boolean)
  into v_n, v_bad
  from jsonb_array_elements(v_cases -> 'entries') e;
  if v_n < 100 then raise exception 'FAIL: only % entries in the case file', v_n; end if;
  if v_bad is not null then raise exception 'FAIL: the database reads the entry "%" another way than the site', v_bad; end if;
  raise notice 'ok: % entries are a panel, or not, as the site says', v_n;

  select count(*), min((l.value -> 'list')::text) filter (
    where private.listed_panel_label(l.value -> 'list', (l.value ->> 'count')::integer) is distinct from (l.value ->> 'label'))
  into v_n, v_bad
  from jsonb_array_elements(v_cases -> 'lists') l;
  if v_n < 25 then raise exception 'FAIL: only % lists in the case file', v_n; end if;
  if v_bad is not null then raise exception 'FAIL: the database words the list % another way than the site', v_bad; end if;
  raise notice 'ok: % lists get the words the site gives them', v_n;
end $$;

-- 4. Values that are not a provider's word are refused.
do $$
declare
  v_sql text;
begin
  foreach v_sql in array array[
    $q$update public.provider_tests set biomarker_count_qualifier = 'about' where test_name = 'up to'$q$,
    $q$update public.provider_tests set food_count = 0 where test_name = 'foods'$q$,
    $q$update public.provider_tests set measurement_type = 'drinks' where test_name = 'foods'$q$]
  loop
    begin
      execute v_sql;
      raise exception 'FAIL: accepted %', v_sql;
    exception when check_violation then null;
    end;
  end loop;
  raise notice 'ok: another word, a count of 0 and an unknown unit are refused';
end $$;

-- 5. A visitor can read the listing, and not the copy's writer.
do $$
begin
  if not has_table_privilege('anon', 'public.unified_provider_tests', 'select')
    or not has_table_privilege('authenticated', 'public.unified_provider_tests', 'select')
    or not has_table_privilege('anon', 'cache.unified_provider_tests_mv', 'select')
    or has_table_privilege('anon', 'cache.unified_provider_tests_mv', 'insert') then
    raise exception 'FAIL: the listing''s access changed';
  end if;
  if not exists (select 1 from public.api_v1_tests) then
    raise exception 'FAIL: the public API view no longer answers';
  end if;
  raise notice 'ok: visitors still read the listing, and the public API view on it still answers';
end $$;
\echo 'ok: ALL PASSED'
