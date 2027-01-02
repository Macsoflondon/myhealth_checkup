-- The public listing reads the accreditation record and the one total rule,
-- derives where a sample can be given, and says whether a test is in stock.
--
-- What changes in unified_provider_tests. Everything else is the text of
-- migration 20261229130000, section 4: sections 2 and 3 below are that text
-- with these expressions changed.
--   lab_ukas_accredited, lab_cqc_regulated, lab_iso15189
--     were the test's own stored columns. They are now the provider's row in
--     provider_accreditations (20270102132500): true when the record shows
--     that scheme (is_shown), otherwise empty. Never false.
--   total_expected_cost
--     was worked out in the listing. It is now
--     private.provider_test_expected_total() (20270102132501), the function
--     that also writes provider_tests.total_expected_cost. It takes the same
--     steps, so the figure is the same on every test.
--   location_options
--     was the stored column, which no live sync maintains. On the 765 listed
--     tests it contradicted home_kit_available or clinic_visit_available on 44
--     (Goodbody Clinic 18, London Medical Laboratory 19, Lola Health 6, Randox
--     1) and was empty on 275. It is now worked out from the facts beside it:
--     a list holding "home_kit", "clinic_visit" and "home_visit" (a nurse at
--     your home), in that order, for each one the test is sold with. Empty
--     when none is stated. Same type (jsonb) and shape (a list of words).
--   in_stock (new, the 39th and last column)
--     provider_tests.in_stock as stored: false when the provider's page showed
--     the test as sold out, empty when not known. A sold-out test stays listed.
--     Live today: true on 761 listed tests, false on 4 (Medichecks Advanced
--     Diabetes, Blood Urea Nitrogen (BUN) and Calcium; Randox Type 1 Diabetes
--     Risk Quickdraw), empty on none.
-- The other 33 columns, their order, their types and the rows are unchanged.
-- The listing no longer reads the stored location_options or the three stored
-- flags at all.
--
-- What a visitor sees change when this runs (counted on 30/12/2026 on the 765
-- listed tests): the flags follow the record. Clinilabs shows all three on
-- 139 tests (was 134). Medichecks no longer shows CQC on 192. Goodbody Clinic
-- (67), London Medical Laboratory (37) and EDGE (12) no longer show UKAS or
-- ISO 15189. Lola Health (95) and London Health Company (28) show none. No
-- total changes. location_options changes on 374 tests (the 275 that were
-- empty are filled, none becomes empty): 184 then list home_kit, 699
-- clinic_visit and 281 home_visit.
--
-- How the new definition takes effect: the copy is built here, with its rows,
-- as cache.unified_provider_tests_mv_next, and the public view is pointed at
-- it and the old copy dropped in one step. Both happen under the lock the
-- refresh job takes, so the job (every minute) either finishes first or skips
-- a run. From then on the job refreshes the new copy, and a change to
-- provider_accreditations marks it for a refresh like the other three tables.
--
-- Safe to run twice.
--
-- Undo: run section 4 of 20261229130000 again after
--   drop view public.unified_provider_tests cascade;   -- a view cannot lose a column in place
-- and recreate the views that read it (api_v1_tests and the three built on
-- it, catalogue_freshness), then
--   drop trigger catalogue_cache_mark_change on public.provider_accreditations;

-- 1. Locks ---------------------------------------------------------------------
-- First, or a refresh that starts half way waits for provider_tests while this file waits for its lock.
select pg_advisory_xact_lock(hashtextextended('cache.refresh_unified_provider_tests', 0));
-- No test is written while the copy is built and checked. Readers are not held.
-- Inside a block, because Supabase runs a migration as one batch in an implicit
-- transaction, where a top-level LOCK TABLE is refused. The lock is held to the
-- end of that transaction, which is the end of this file.
do $$
begin
  lock table public.provider_tests in share row exclusive mode;
end $$;

-- 2. The copy --------------------------------------------------------------------
drop materialized view if exists cache.unified_provider_tests_mv_next;
create materialized view cache.unified_provider_tests_mv_next as
with rules as (
  select r.provider_id,
    max(r.fee_type) filter (where r.route = 'home_kit') as kit_type,
    max(r.fee_amount) filter (where r.route = 'home_kit') as kit_amount,
    max(r.note) filter (where r.route = 'home_kit') as kit_note,
    max(r.fee_type) filter (where r.route = 'clinic_only') as clinic_type,
    max(r.fee_amount) filter (where r.route = 'clinic_only') as clinic_amount,
    max(r.note) filter (where r.route = 'clinic_only') as clinic_note,
    max(r.fee_type) filter (where r.route = 'any') as any_type,
    max(r.fee_amount) filter (where r.route = 'any') as any_amount,
    max(r.note) filter (where r.route = 'any') as any_note,
    max(r.fee_type) filter (where r.route = 'home_visit') as visit_type,
    max(r.fee_amount) filter (where r.route = 'home_visit') as visit_amount,
    max(r.note) filter (where r.route = 'home_visit') as visit_note,
    max(r.fee_type) filter (where r.route = 'own_draw') as own_type,
    max(r.note) filter (where r.route = 'own_draw') as own_note
  from public.provider_collection_fee_rules r
  group by r.provider_id
), listed as (
  select pt.id, pt.provider_id, pt.test_name, pt.description, pt.price, pt.original_price, pt.discount_percentage,
         pt.is_addon, pt.canonical_category, pt.sample_type, pt.collection_method, pt.collection_fee_type,
         pt.collection_fee, pt.clinic_phlebotomy_cost, pt.home_phlebotomy_cost, pt.home_phlebotomy_option,
         pt.clinical_review_type, pt.clinical_review_fee, pt.biomarker_count,
         pt.biomarkers_list, pt.turnaround_days_text, pt.url, pt.url_verified, pt.image_url, pt.is_popular,
         pt.popularity_rank, pt.scraped_at, pt.updated_at, pt.home_kit_available, pt.clinic_visit_available,
         pt.in_stock, pt.last_validated_at,
         m.sample_type as m_sample_type, m.collection_method as m_collection_method,
         m.clinical_review_type as m_clinical_review_type, m.clinical_review_fee as m_clinical_review_fee
  from public.provider_tests pt
  left join lateral (
    select m2.sample_type, m2.collection_method, m2.clinical_review_type, m2.clinical_review_fee
    from public.provider_test_mapping m2
    where m2.provider_id = pt.provider_id
      and m2.provider_test_id = pt.provider_test_id
      and m2.availability_status = 'available'
    order by (m2.provider_test_uuid = pt.id) desc nulls last,
             (m2.sample_type is not null or m2.collection_method is not null or m2.collection_fee_type is not null or m2.clinical_review_type is not null) desc,
             m2.updated_at desc nulls last,
             m2.id
    limit 1
  ) m on true
  where pt.is_active = true
), sampled as (
  select l.*,
    -- The test's own wording first. The mapping row is older.
    case
      when nullif(btrim(l.sample_type), '') is null then l.m_sample_type
      when l.sample_type ~* 'capillary|quickdraw' then 'capillary'
      when l.sample_type ~* 'nail' then 'nail'
      when l.sample_type ~* 'semen|sperm' then 'semen'
      when l.sample_type ~* 'venous|blood' and l.sample_type ~* 'urine|swab|stool|saliva' then 'multiple'
      when l.sample_type ~* 'urine' and l.sample_type ~* 'swab' then 'urine_or_swab'
      when l.sample_type ~* 'finger' and l.sample_type ~* 'venous|blood' then 'multiple'
      when l.sample_type ~* 'finger' then 'finger_prick'
      when l.sample_type ~* 'venous|blood' then 'venous'
      when l.sample_type ~* 'saliva' then 'saliva'
      when l.sample_type ~* 'stool|faec' then 'stool'
      when l.sample_type ~* 'urine' then 'urine'
      when l.sample_type ~* 'cheek|buccal' then 'buccal_swab'
      when l.sample_type ~* 'swab' then 'swab'
      else 'other'
    end as norm_sample_type,
    -- Type and fee from the same source, never one from each.
    coalesce(l.clinical_review_type, l.m_clinical_review_type) as review_type,
    case when l.clinical_review_type is not null then l.clinical_review_fee else l.m_clinical_review_fee end as review_fee
  from listed l
), sold as (
  select s.*,
    s.norm_sample_type is null or s.norm_sample_type = any (array['venous', 'finger_prick', 'capillary', 'multiple']) as is_blood,
    s.is_addon is not true and s.home_kit_available is true as sells_kit,
    s.is_addon is not true and s.clinic_visit_available is true as sells_clinic,
    s.is_addon is not true and (s.home_phlebotomy_cost > 0 or s.home_phlebotomy_option is true) as sells_visit
  from sampled s
), charged as (
  select s.*, r.kit_note, r.visit_note, r.own_note,
    coalesce(r.kit_type, r.any_type) as kit_type,
    coalesce(r.clinic_type, r.any_type) as clinic_type,
    case when r.clinic_type is null then r.any_note else r.clinic_note end as clinic_note,
    r.visit_type,
    s.is_blood and s.is_addon is not true and (
      s.collection_fee_type = 'self_arranged'
      or (s.collection_fee_type is null and s.sells_visit and r.own_type = 'none')
    ) as sells_own_draw,
    -- What each route adds to the price. Null when not sold or not stated.
    case when s.sells_kit then
      case when coalesce(r.kit_type, r.any_type) = 'none' then 0
           else case when r.kit_type is null then r.any_amount else r.kit_amount end
      end
    end as kit_fee,
    case when s.sells_clinic then
      case
        when not s.is_blood then
          case when coalesce(r.clinic_type, r.any_type) = 'none' then 0 else nullif(s.collection_fee, 0) end
        when case when r.clinic_type is null then r.any_amount else r.clinic_amount end > 0
          then case when r.clinic_type is null then r.any_amount else r.clinic_amount end
        when s.clinic_phlebotomy_cost > 0 then s.clinic_phlebotomy_cost
        when coalesce(r.clinic_type, r.any_type) = 'none' then 0
        when coalesce(r.clinic_type, r.any_type) = 'varies' then s.clinic_phlebotomy_cost
      end
    end as clinic_fee,
    case when s.sells_visit and s.is_blood
      then coalesce(r.visit_amount, nullif(s.home_phlebotomy_cost, 0))
    end as visit_fee
  from sold s
  left join rules r on r.provider_id = s.provider_id
), cheapest as (
  select c.*,
    -- least() skips nulls, so a route with no stated fee never wins.
    least(c.kit_fee, c.clinic_fee, c.visit_fee, case when c.sells_own_draw then 0 end) as best_fee
  from charged c
), routed as (
  select c.*,
    -- At the same price the route that includes more comes first.
    case
      when c.best_fee is null then null
      when c.kit_fee = c.best_fee then 'home_kit'
      when c.clinic_fee = c.best_fee then 'clinic'
      when c.visit_fee = c.best_fee then 'home_visit'
      else 'own_draw'
    end as best_route
  from cheapest c
)
select
  id,
  provider_id,
  case provider_id
    when 'sports-blood-tests' then 'EDGE'
    when 'randox' then 'Randox Health'
    when 'medichecks' then 'Medichecks'
    when 'lola-health' then 'Lola Health'
    when 'goodbody-clinic' then 'Goodbody Clinic'
    when 'london-medical-laboratory' then 'London Medical Laboratory'
    when 'london-health-company' then 'London Health Company'
    when 'medical-diagnosis' then 'Medical Diagnosis'
    when 'clinilabs' then 'Clinilabs'
    else initcap(replace(provider_id, '-', ' '))
  end as provider_name,
  test_name,
  description,
  price,
  original_price,
  discount_percentage,
  is_addon,
  case lower(coalesce(canonical_category, ''))
    when 'gut' then 'gut-health'
    when 'vitamins-minerals' then 'vitamins'
    when '' then null::text
    else lower(canonical_category)
  end as category_primary,
  case lower(coalesce(canonical_category, ''))
    when 'general-health' then 'General Health'
    when 'heart' then 'Cardiovascular'
    when 'diabetes' then 'Metabolic & Diabetes'
    when 'thyroid' then 'Thyroid'
    when 'vitamins' then 'Nutrition & Vitamins'
    when 'vitamins-minerals' then 'Nutrition & Vitamins'
    when 'liver-health' then 'Liver Health'
    when 'liver' then 'Liver Health'
    when 'kidney-health' then 'Kidney Health'
    when 'mens-health' then 'Men''s Health'
    when 'womens-health' then 'Women''s Health'
    when 'sports-performance' then 'Sports & Performance'
    when 'inflammation' then 'Inflammation'
    when 'wellness' then 'Wellness'
    when 'blood-health' then 'Blood Health'
    when 'cancer-screening' then 'Cancer & Tumour Markers'
    when 'fertility' then 'Fertility & Reproductive'
    when 'general-wellness' then 'General Wellness'
    when 'sexual-health' then 'Sexual Health'
    when 'gut-health' then 'Gut Health'
    when 'gut' then 'Gut Health'
    when 'allergy' then 'Allergy & Immunology'
    when 'allergy-testing' then 'Allergy & Immunology'
    when 'genetic-testing' then 'Genetic Testing'
    when 'hormones' then 'Hormones & Endocrine'
    else 'Other'
  end as body_system,
  norm_sample_type as sample_type,
  sample_type as sample_type_raw,
  coalesce(collection_method, m_collection_method) as collection_method,
  case
    when best_route = 'own_draw' then 'self_arranged'
    when best_fee = 0 then 'none'
    when (best_route = 'home_kit' and kit_type = 'from')
      or (best_route = 'clinic' and is_blood and clinic_type = 'from')
      or (best_route = 'home_visit' and visit_type = 'from') then 'from'
    when best_fee > 0 then 'fixed'
  end as collection_fee_type,
  case
    -- What the provider asks for its cheapest blood draw.
    when best_route = 'own_draw' then least(nullif(clinic_fee, 0), nullif(visit_fee, 0))
    else nullif(best_fee, 0)
  end::numeric(6,2) as collection_fee_amount,
  review_type as clinical_review_type,
  review_fee::numeric(6,2) as clinical_review_fee,
  -- The one rule, which also writes provider_tests.total_expected_cost.
  private.provider_test_expected_total(
    provider_id, price, is_addon, sample_type, m_sample_type,
    home_kit_available, clinic_visit_available, home_phlebotomy_option,
    home_phlebotomy_cost, clinic_phlebotomy_cost, collection_fee, collection_fee_type,
    clinical_review_type, clinical_review_fee, m_clinical_review_type, m_clinical_review_fee
  ) as total_expected_cost,
  biomarker_count,
  biomarkers_list,
  coalesce(jsonb_array_length(case when jsonb_typeof(biomarkers_list) = 'array' then biomarkers_list else '[]'::jsonb end), 0) as biomarkers_listed,
  turnaround_days_text,
  url,
  url_verified,
  image_url,
  is_popular,
  popularity_rank,
  scraped_at,
  updated_at,
  home_kit_available,
  clinic_visit_available,
  -- Where the sample can be given, from the facts beside it and the nurse
  -- visit the fee steps use. Empty when none is stated.
  nullif(to_jsonb(array_remove(array[
    case when home_kit_available is true then 'home_kit' end,
    case when clinic_visit_available is true then 'clinic_visit' end,
    case when home_phlebotomy_option is true or home_phlebotomy_cost > 0 then 'home_visit' end
  ], null)), '[]'::jsonb) as location_options,
  -- The provider's record, not the test's own columns. True or empty, never false.
  private.provider_accreditation_shown(provider_id, 'ukas') as lab_ukas_accredited,
  private.provider_accreditation_shown(provider_id, 'cqc') as lab_cqc_regulated,
  private.provider_accreditation_shown(provider_id, 'iso15189') as lab_iso15189,
  case best_route
    when 'home_kit' then kit_note
    when 'clinic' then case when is_blood or clinic_type = 'none' then clinic_note end
    when 'home_visit' then visit_note
    when 'own_draw' then own_note
  end as collection_fee_note,
  coalesce(last_validated_at, scraped_at) as price_checked_at,
  -- As the provider's page last showed it. False is sold out. Empty is not known.
  in_stock
from routed
with data;

create unique index unified_provider_tests_mv_next_id_key on cache.unified_provider_tests_mv_next (id);
analyze cache.unified_provider_tests_mv_next;
revoke all on cache.unified_provider_tests_mv_next from public, anon, authenticated, service_role;
grant select on cache.unified_provider_tests_mv_next to anon, authenticated, service_role;

-- 3. The swap -------------------------------------------------------------------
-- Swap in one step, under the lock taken at the top. The public view is
-- replaced, not dropped, so everything that reads it stays.
do $$
begin
  create or replace view public.unified_provider_tests
  with (security_invoker = true) as
  select id, provider_id, provider_name, test_name, description, price, original_price, discount_percentage,
         is_addon, category_primary, body_system, sample_type, sample_type_raw, collection_method,
         collection_fee_type, collection_fee_amount, clinical_review_type, clinical_review_fee,
         total_expected_cost, biomarker_count, biomarkers_list, biomarkers_listed, turnaround_days_text,
         url, url_verified, image_url, is_popular, popularity_rank, scraped_at, updated_at,
         home_kit_available, clinic_visit_available, location_options, lab_ukas_accredited,
         lab_cqc_regulated, lab_iso15189, collection_fee_note, price_checked_at, in_stock
  from cache.unified_provider_tests_mv_next;
  drop materialized view if exists cache.unified_provider_tests_mv;
  alter materialized view cache.unified_provider_tests_mv_next rename to unified_provider_tests_mv;
  alter index cache.unified_provider_tests_mv_next_id_key rename to unified_provider_tests_mv_id_key;
end $$;

comment on materialized view cache.unified_provider_tests_mv is
  'Precomputed rows behind public.unified_provider_tests. Refreshed by cache.refresh_unified_provider_tests() (pg_cron job refresh-catalogue-cache). Applies the anon RLS filter on provider_test_mapping (availability_status = available).';
comment on view public.unified_provider_tests is
  'One row per active provider test, read from cache.unified_provider_tests_mv. The copy refreshes within about a minute of any change to provider_tests, provider_test_mapping, provider_collection_fee_rules or provider_accreditations. The collection_fee columns and total_expected_cost describe the cheapest way to give the sample; self_arranged means total_expected_cost leaves the blood draw out and collection_fee_amount is the cheapest draw the provider sells. total_expected_cost comes from private.provider_test_expected_total(), which also writes provider_tests.total_expected_cost. lab_ukas_accredited, lab_cqc_regulated and lab_iso15189 are true when provider_accreditations shows that scheme for the provider (is_shown) and empty otherwise, never false. location_options is worked out from the row: a list of home_kit, clinic_visit and home_visit, empty when none is stated. in_stock is false when the provider showed the test as sold out and empty when not known; a sold-out test stays listed. price_checked_at is when the 6-hourly sync last confirmed the row on the provider site.';

-- 4. A changed status refreshes the copy ---------------------------------------------
drop trigger if exists catalogue_cache_mark_change on public.provider_accreditations;
create trigger catalogue_cache_mark_change
  after insert or update or delete or truncate on public.provider_accreditations
  for each statement execute function cache.note_catalogue_change();

-- 5. Checks ----------------------------------------------------------------------
do $$
declare
  v_active bigint;
  v_copy bigint;
  v_bad bigint;
begin
  select count(*) into v_active from public.provider_tests where is_active = true;
  select count(*) into v_copy from public.unified_provider_tests;
  if v_copy <> v_active then
    raise exception 'unified_provider_tests holds % rows for % active tests', v_copy, v_active;
  end if;
  select count(*) into v_bad from public.unified_provider_tests
  where total_expected_cost < price
     or (is_addon and collection_fee_type is not null)
     or (collection_fee_type in ('fixed', 'from') and coalesce(collection_fee_amount, 0) <= 0);
  if v_bad > 0 then
    raise exception 'unified_provider_tests holds % rows with an impossible collection fee', v_bad;
  end if;
  -- The fee columns and the total describe the same route.
  select count(*) into v_bad from public.unified_provider_tests
  where total_expected_cost is distinct from round(
    nullif(price, 0)
      + case when collection_fee_type in ('fixed', 'from') then collection_fee_amount else 0 end
      + case
          when clinical_review_type is not null
           and clinical_review_type <> all (array['optional', 'not_included', 'not_available'])
          then coalesce(clinical_review_fee, 0)
          else 0
        end, 2);
  if v_bad > 0 then
    raise exception 'unified_provider_tests holds % rows whose total is not the price plus the fee and review shown', v_bad;
  end if;
  select count(*) into v_bad
  from public.provider_tests t
  join public.unified_provider_tests u on u.id = t.id
  where t.total_expected_cost is distinct from u.total_expected_cost
     or t.in_stock is distinct from u.in_stock
     or (t.lab_ukas_accredited, t.lab_cqc_regulated, t.lab_iso15189)
       is distinct from (u.lab_ukas_accredited, u.lab_cqc_regulated, u.lab_iso15189);
  if v_bad > 0 then
    raise exception '% listed tests store a total, a stock state or an accreditation flag the listing does not show', v_bad;
  end if;
  select count(*) into v_bad from public.unified_provider_tests
  where lab_ukas_accredited is false or lab_cqc_regulated is false or lab_iso15189 is false;
  if v_bad > 0 then
    raise exception 'unified_provider_tests holds % rows with a false accreditation flag', v_bad;
  end if;
  -- Where a sample can be given agrees with the two flags beside it.
  select count(*) into v_bad from public.unified_provider_tests
  where coalesce(location_options ? 'home_kit', false) is distinct from (home_kit_available is true)
     or coalesce(location_options ? 'clinic_visit', false) is distinct from (clinic_visit_available is true)
     or (location_options is not null
       and (jsonb_typeof(location_options) <> 'array' or jsonb_array_length(location_options) = 0));
  if v_bad > 0 then
    raise exception 'unified_provider_tests holds % rows whose location_options contradicts the routes', v_bad;
  end if;
end $$;
