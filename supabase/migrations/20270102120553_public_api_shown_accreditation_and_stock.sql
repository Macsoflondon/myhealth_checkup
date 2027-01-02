-- The public API serves the accreditation a visitor may see, and stock (LEAD-17).
--
-- api_v1_providers served provider_metadata.accreditations word for word. Those
-- lines are research notes about named companies, such as "claimed but
-- contradicted", written for the owner. The one record is now
-- public.provider_accreditations (20270102120500), and only its shown rows
-- (is_shown) are public. The view now lists those rows for each provider and
-- scheme, with no note and no status of a row that is not shown.
--
--   accreditation_notes       gone
--   accreditation_checked_on  the oldest check behind the shown rows, else null
--   accreditations            new, last: a list of shown rows, empty when none
--
-- api_v1_tests and api_v1_biomarker_offers gain in_stock as their last column,
-- from the listing: false when the provider showed the test as sold out, null
-- when not known. Nothing else in the two views changes.
--
-- Changes no data. The function now live selects * from api_v1_providers and
-- answers an empty list of notes until the new one is deployed. The new one
-- needs these columns, so this file runs first.
--
-- To undo: put the function back first, then
--   drop view public.api_v1_providers;
-- and create it again from 20260927200639, with its comment, revoke and grant.
-- in_stock can stay: a view cannot lose a column without being dropped, and an
-- extra column harms no reader.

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
  coalesce(pt.last_validated_at, pt.scraped_at) < now() - interval '7 days' as price_check_stale,
  u.in_stock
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
  t.in_stock
from public.provider_test_biomarkers ptb
join public.biomarker_hub h on h.id = ptb.biomarker_id
join public.biomarker_hub c on c.id = coalesce(h.canonical_id, h.id) and c.status <> 'duplicate'
join public.api_v1_tests t on t.id = ptb.provider_test_id
order by c.id, t.id;

drop view if exists public.api_v1_providers;
create view public.api_v1_providers
with (security_invoker = on) as
with t as (
  select
    a.provider_id,
    count(*) filter (where not a.is_addon) as test_count,
    count(*) filter (where a.is_addon) as addon_count,
    min(a.total_expected_cost_gbp) filter (where not a.is_addon) as min_total_expected_cost_gbp,
    max(a.total_expected_cost_gbp) filter (where not a.is_addon) as max_total_expected_cost_gbp,
    bool_or(a.home_kit_available) as offers_home_kits,
    bool_or(a.clinic_visit_available) as offers_clinic_visits,
    max(a.last_checked_at) as prices_last_checked_at
  from public.api_v1_tests a
  group by a.provider_id
), shown as (
  select
    r.provider_id,
    min(r.checked_on) as checked_on,
    jsonb_agg(jsonb_build_object(
      'scheme', r.scheme,
      'holder_name', r.holder_name,
      'holder_is_partner', r.holder_is_partner,
      'reference', r.reference,
      'register_url', r.register_url,
      'evidence_url', r.evidence_url,
      'scope', r.scope_note,
      'checked_on', r.checked_on
    ) order by r.scheme) as rows
  from public.provider_accreditations r
  where r.is_shown
  group by r.provider_id
)
select
  t.provider_id as id,
  coalesce(pm.provider_name, initcap(replace(t.provider_id, '-', ' '))) as name,
  pm.website_url,
  pm.metadata ->> 'legal_name' as legal_name,
  pm.metadata ->> 'companies_house_number' as companies_house_number,
  shown.checked_on as accreditation_checked_on,
  t.test_count,
  t.addon_count,
  t.min_total_expected_cost_gbp,
  t.max_total_expected_cost_gbp,
  t.offers_home_kits,
  t.offers_clinic_visits,
  t.prices_last_checked_at,
  coalesce(shown.rows, '[]'::jsonb) as accreditations
from t
left join public.provider_metadata pm on pm.slug = t.provider_id
left join shown on shown.provider_id = t.provider_id;

comment on view public.api_v1_providers is
  'Public API v1 contract. accreditations lists the shown rows of provider_accreditations (is_shown), one for each scheme, never a research note or a row that is not shown. An empty list means none is confirmed. accreditation_checked_on is the oldest check behind them.';

revoke all on public.api_v1_tests, public.api_v1_biomarker_offers, public.api_v1_providers
  from public, anon, authenticated;
grant select on public.api_v1_tests, public.api_v1_biomarker_offers, public.api_v1_providers
  to service_role;
