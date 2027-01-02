-- The public API and the assistant tools say how a provider words its count.
--
-- Since 20270102130540 a test holds the word its provider puts before a count
-- ("up to", "over", "at least"), what the count counts (measurement_type) and a
-- number of foods (food_count). The site's cards use them. The public API and
-- find_tests_by_biomarker gave the bare number, so "up to 150" read as 150.
--
--   api_v1_tests, api_v1_biomarker_offers: the new columns, last.
--     The text is 20270102130553 with these columns and the two changes below.
--   api_v1_tests.clinical_review_stated, last: what the provider's own page says
--     about a clinician reviewing the results, null when it says neither. The
--     test page shows it. The view gave clinical_review_type alone, which 13 of
--     765 listed tests hold, so a stated review was missing from the API.
--   home_kit_available, clinic_visit_available and provider_url_verified are
--     null when the row does not say. They read false, which is a "no" that no
--     provider gave. No listed test holds null in any of them on 01/01/2027.
--   mcp_find_tests_by_biomarker(): the same three beside each test.
--     The text is 20261001090000, which is what live runs on 31/12/2026, with
--     these columns and no other change.
--
-- A total leaves the blood draw out when collection_fee_type is self_arranged
-- (122 of 765 listed tests on 31/12/2026) or varies. The offers view and the
-- search gave that total with nothing to say so. Both now carry the fee's type
-- and amount, last: collection_fee_type and collection_fee_gbp in the view,
-- collection_fee_type and collection_fee_amount in the search.
--
-- A list can name a panel nobody has itemised ("Full Blood Count"). Its number
-- counts lines, not biomarkers, so the site shows the listing's panel_label
-- ("21 tests listed, including 1 panel") in its place: 47 of 765 listed tests on
-- 31/12/2026. The two views and the search carry it, last.
--
-- Changes no data and, but for those three nulls, no existing column or field. create or replace keeps the
-- access of all three. public-api asks for the columns, so this runs first.
--
-- To undo: put public-api back first, then run the function's text from
-- 20261001090000 again. The columns can stay: a view cannot lose one without
-- being dropped, and an extra column harms no reader.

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
  pt.home_kit_available,
  pt.clinic_visit_available,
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
  pt.url_verified as provider_url_verified,
  coalesce(pt.last_validated_at, pt.scraped_at) as last_checked_at,
  coalesce(pt.last_validated_at, pt.scraped_at) < now() - interval '7 days' as price_check_stale,
  u.in_stock,
  pt.biomarker_count_qualifier,
  pt.measurement_type,
  pt.food_count,
  u.panel_label,
  pt.gp_review_included as clinical_review_stated
from public.provider_tests pt
left join public.unified_provider_tests u on u.id = pt.id
left join public.provider_metadata pm on pm.slug = pt.provider_id
where pt.is_active = true
  and pt.price > 0
  and pt.test_name !~* '(\[collection method\]|^collection method|phlebotomy course|award in)';

create or replace view public.api_v1_biomarker_offers
with (security_invoker = on) as
select distinct on (c.id, t.id)
  c.id as biomarker_id,
  c.name as biomarker_name,
  c.abbreviation as biomarker_abbreviation,
  c.category_consumer as biomarker_category,
  t.id as test_id,
  t.provider_id,
  t.provider_name,
  t.test_name,
  t.is_addon,
  t.price_gbp,
  t.total_expected_cost_gbp,
  t.biomarker_count,
  t.sample_type,
  t.home_kit_available,
  t.clinic_visit_available,
  t.turnaround_days,
  t.turnaround_text,
  t.provider_url,
  t.last_checked_at,
  t.price_check_stale,
  t.in_stock,
  t.biomarker_count_qualifier,
  t.measurement_type,
  t.food_count,
  t.collection_fee_type,
  t.collection_fee_gbp,
  t.panel_label
from public.provider_test_biomarkers ptb
join public.biomarker_hub h on h.id = ptb.biomarker_id
join public.biomarker_hub c on c.id = coalesce(h.canonical_id, h.id) and c.status <> 'duplicate'
join public.api_v1_tests t on t.id = ptb.provider_test_id
order by c.id, t.id;

CREATE OR REPLACE FUNCTION public.mcp_find_tests_by_biomarker(
  p_name text, p_max_price numeric DEFAULT NULL, p_limit int DEFAULT 25
)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  WITH pattern AS (
    SELECT '%' || replace(replace(replace(lower(trim(p_name)), '\', '\\'), '%', '\%'), '_', '\_') || '%' AS p
  ),
  hits AS (
    SELECT u.id, u.test_name, u.provider_id, u.provider_name, u.price,
           u.total_expected_cost, u.biomarker_count, u.turnaround_days_text,
           u.sample_type, u.url, u.updated_at,
           u.biomarker_count_qualifier, u.measurement_type, u.food_count,
           u.collection_fee_type, u.collection_fee_amount, u.panel_label,
           (SELECT jsonb_agg(e) FROM jsonb_array_elements_text(u.biomarkers_list) e, pattern
             WHERE lower(e) LIKE pattern.p ESCAPE '\') AS matched_biomarkers
    FROM public.unified_provider_tests u
    WHERE coalesce(u.is_addon, false) = false
      AND jsonb_typeof(u.biomarkers_list) = 'array'
      AND (p_max_price IS NULL OR u.total_expected_cost <= p_max_price)
  ),
  matched AS (SELECT * FROM hits WHERE matched_biomarkers IS NOT NULL)
  SELECT jsonb_build_object(
    'total_matches', (SELECT count(*) FROM matched),
    'tests', coalesce((
      SELECT jsonb_agg(to_jsonb(m) ORDER BY m.total_expected_cost ASC NULLS LAST, m.id)
      FROM (SELECT * FROM matched ORDER BY total_expected_cost ASC NULLS LAST, id
            LIMIT least(greatest(coalesce(p_limit, 25), 1), 100)) m
    ), '[]'::jsonb)
  )
$$;
