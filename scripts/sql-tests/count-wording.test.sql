-- The word beside a count, what it counts and a number of foods reach the public
-- API's views and the assistant's search (migration 20270102120558). Run by
-- run-sync-listing.sh after its own checks. Raises on the first wrong answer.
create function public.word_check(p_ok boolean, p_label text) returns void
language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'FAIL: %', p_label; end if;
  raise notice 'ok: %', p_label;
end $$;

select word_check(
  (select count(*) > 0 and bool_and(to_jsonb(a) - array['biomarker_count_qualifier', 'measurement_type', 'food_count', 'panel_label', 'clinical_review_stated']
      -- Three that read false for a row that says nothing (20270102120558).
      || jsonb_build_object('home_kit_available', coalesce(a.home_kit_available, false),
           'clinic_visit_available', coalesce(a.clinic_visit_available, false),
           'provider_url_verified', coalesce(a.provider_url_verified, false)) = b.j)
   from public.api_v1_tests a join public.api_before b using (id))
  and (select count(*) from public.api_v1_tests) = (select count(*) from public.api_before),
  'every column the API had keeps its value');
select word_check(
  (select b.j -> 'total_matches' = n.j -> 'total_matches' and jsonb_array_length(n.j -> 'tests') > 0 and not exists (
     select 1 from jsonb_array_elements(b.j -> 'tests') with ordinality x(t, i)
     join jsonb_array_elements(n.j -> 'tests') with ordinality y(t, i) using (i)
     where y.t - array['biomarker_count_qualifier', 'measurement_type', 'food_count', 'collection_fee_type', 'collection_fee_amount', 'panel_label'] <> x.t)
   from public.found_before b, (select public.mcp_find_tests_by_biomarker('e', null, 100) as j) n),
  'the search finds the same tests in the same order with the same fields');

-- One row that says yes, one that says no, one that says nothing.
with three as (select id, row_number() over (order by id) as n from public.api_v1_tests order by id limit 3)
update public.provider_tests t
set gp_review_included = case n when 1 then true when 2 then false end,
    home_kit_available = case n when 1 then true when 2 then false end,
    clinic_visit_available = case n when 1 then true when 2 then false end,
    url_verified = case n when 1 then true when 2 then false end
from three where t.id = three.id;
select cache.refresh_unified_provider_tests(true);
select word_check(
  (select count(distinct (a.clinical_review_stated, a.home_kit_available, a.clinic_visit_available, a.provider_url_verified)) = 3
   from (select * from public.api_v1_tests order by id limit 3) a),
  'yes, no and nothing stay three answers in the API');
select word_check(
  (select count(*) > 0 and bool_and((a.clinical_review_stated, a.home_kit_available, a.clinic_visit_available, a.provider_url_verified)
     is not distinct from (t.gp_review_included, t.home_kit_available, t.clinic_visit_available, t.url_verified))
   from public.api_v1_tests a join public.provider_tests t using (id)),
  'what a row does not say about a review, a kit, a clinic or its link is null');

-- Every one of the four columns is set on both rows: the two tests are whichever
-- sort first by a random id, and an earlier scenario left some rows with a unit
-- or a food count of their own.
update public.provider_tests
set biomarker_count = 150, biomarker_count_qualifier = 'up to', measurement_type = 'biomarkers',
    food_count = null, biomarkers_list = '["Zz marker"]'
where id = (select id from public.api_v1_tests where not is_addon order by id limit 1);
update public.provider_tests
set biomarker_count = null, biomarker_count_qualifier = null, measurement_type = 'foods_and_drinks',
    food_count = 200, biomarkers_list = '["Zz food"]'
where id = (select id from public.api_v1_tests where not is_addon order by id offset 1 limit 1);
select cache.refresh_unified_provider_tests(true);
insert into public.biomarker_hub (id, name, status) values ('00000000-0000-4000-8000-000000000001', 'Zz', 'active');
insert into public.provider_test_biomarkers (provider_test_id, biomarker_id)
select id, '00000000-0000-4000-8000-000000000001' from public.api_v1_tests;

select word_check(
  (select array_agg((a.biomarker_count, a.biomarker_count_qualifier, a.measurement_type, a.food_count)::text order by a.food_count nulls first)
     = array['(150,"up to",biomarkers,)', '(,,foods_and_drinks,200)']
   from public.api_v1_tests a where a.biomarkers ->> 0 like 'Zz%'),
  'a test in the API carries the word, the unit and the foods');
select word_check(
  (select count(*) > 0 and bool_and((o.biomarker_count_qualifier, o.measurement_type, o.food_count)
     is not distinct from (t.biomarker_count_qualifier, t.measurement_type, t.food_count))
   from public.api_v1_biomarker_offers o join public.api_v1_tests t on t.id = o.test_id),
  'so does every biomarker offer');
select word_check(
  (select count(*) > 0 and bool_and((o.collection_fee_type, o.collection_fee_gbp)
     is not distinct from (t.collection_fee_type, t.collection_fee_gbp))
   from public.api_v1_biomarker_offers o join public.api_v1_tests t on t.id = o.test_id)
  and (select bool_and((t ->> 'collection_fee_type', (t ->> 'collection_fee_amount')::numeric)
     is not distinct from (u.collection_fee_type, u.collection_fee_amount::numeric))
   from jsonb_array_elements(public.mcp_find_tests_by_biomarker('zz', null, 10) -> 'tests') t
   join public.unified_provider_tests u on u.id = (t ->> 'id')::uuid),
  'an offer and a search result say whether the total holds the blood draw');
select word_check(
  (select array_agg(t ->> 'biomarker_count_qualifier' order by t ->> 'food_count' nulls first) = array['up to', null]
     and array_agg(t ->> 'food_count' order by t ->> 'food_count' nulls first) = array[null, '200']
   from jsonb_array_elements(public.mcp_find_tests_by_biomarker('zz', null, 10) -> 'tests') t),
  'and every test the assistant''s search finds');
-- A list that names a panel: its number counts lines, so the words go with it.
update public.provider_tests
set biomarker_count = 2, biomarker_count_qualifier = null, measurement_type = 'biomarkers',
    food_count = null, biomarkers_list = '["Zz marker", "Full Blood Count"]'
where id = (select id from public.api_v1_tests where biomarkers ->> 0 = 'Zz marker');
select cache.refresh_unified_provider_tests(true);
select word_check(
  (select count(*) = 1 and bool_and(a.panel_label = 'Zz marker + Full Blood Count') and bool_and(a.panel_label = u.panel_label)
   from public.api_v1_tests a join public.unified_provider_tests u using (id) where a.biomarkers ->> 0 = 'Zz marker')
  and (select count(*) > 0 and bool_and(o.panel_label is not distinct from t.panel_label)
       from public.api_v1_biomarker_offers o join public.api_v1_tests t on t.id = o.test_id)
  and (select count(*) = 1 and bool_and(t ->> 'panel_label' = 'Zz marker + Full Blood Count')
       from jsonb_array_elements(public.mcp_find_tests_by_biomarker('zz marker', null, 10) -> 'tests') t),
  'a list that names a panel comes with the listing''s words everywhere');
select word_check(
  not has_table_privilege('anon', 'public.api_v1_tests', 'select')
  and not has_table_privilege('authenticated', 'public.api_v1_biomarker_offers', 'select')
  and has_table_privilege('service_role', 'public.api_v1_tests', 'select')
  and has_function_privilege('anon', 'public.mcp_find_tests_by_biomarker(text, numeric, integer)', 'execute'),
  'and nobody''s access changed');
do $$ begin raise notice 'ALL PASSED'; end $$;
