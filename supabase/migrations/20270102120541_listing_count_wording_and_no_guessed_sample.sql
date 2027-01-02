-- The public listing says how a count is worded, and stops guessing how blood
-- is taken and what a blood draw costs.
--
-- The text is 20270102120502, sections 2 and 3, with these changes and no other:
--   sample_type
--     a stored "Blood" was turned into "venous" whatever the test is sold with.
--     66 Medichecks tests sell a finger-prick kit. Now a clinic or nurse draw
--     alone is "venous", with a home kit beside it "multiple", and a home kit
--     alone leaves it empty until the sync stores "Finger-prick". On the listed
--     tests of 31/12/2026: 63 Medichecks tests go from venous to multiple, 3
--     from venous to empty. The other 245 that store "Blood" stay venous.
--   collection_fee_type and collection_fee_note
--     "varies" and a sentence when the provider sells a clinic draw, sets its
--     fee page by page and this page states none. No row has one today.
--   biomarker_count_qualifier, measurement_type, food_count
--     three new columns at the end (40 to 42), as stored.
--   panel_label
--     a new column at the end (43): the words for a list that names a panel the
--     provider has not itemised, and whose number counts the entries, not what
--     is inside the panel. "21 tests listed, including 1 panel", or the entries
--     themselves when there are three or fewer ("Full Blood Count + Ferritin").
--     Empty for every other test. 47 of the 765 listed tests on 31/12/2026, 41
--     of them from Medical Diagnosis, 37 because "Full Blood Count" is one
--     entry. A test's own page already said this. A card, a table and the hub
--     read the listing and said "21 biomarkers" for the same test. The rule is
--     isPanelEntry and describeBiomarkers in src/lib/resolve-test-fields.ts.
--     Both sides answer the cases in src/lib/__tests__/fixtures/panel-wording.json
--     (panel-wording.test.ts and run-sync-listing.sh), so they cannot drift.
-- Every other column keeps its place, name, type and value. No total moves: a
-- sample of blood is charged the same whether it is venous, multiple or empty.
--
-- How it takes effect is described in 20270102120502: the copy is built beside
-- the old one under the refresh job's lock and swapped in one step. The public
-- view is replaced, not dropped, so everything that reads it stays.
--
-- Safe to run twice. Needs 20270102120540.
--
-- Undo: as in 20270102120502: drop view public.unified_provider_tests cascade,
-- run that file again, and create the views that read it again
-- (catalogue_freshness and the api_v1 views of 20270102120553).

-- 0. The words for a list that names a panel ---------------------------------
-- Four small functions, kept beside the listing that uses them. They read no
-- table and take no lock. The patterns are the ones in resolve-test-fields.ts,
-- written so that both read a name the same way: JavaScript's white space,
-- letters compared without case in the ASCII range only, and a word boundary
-- as "no letter, digit or underscore beside it".

-- A name as the site reads it: without the outer white space trim() takes off.
create or replace function private.listed_entry_name(p_name text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(p_name, E' \t\n\u000b\f\r\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff')
$$;
revoke all on function private.listed_entry_name(text) from public, anon, authenticated;
grant execute on function private.listed_entry_name(text) to service_role;
comment on function private.listed_entry_name(text) is
  'A list entry without its outer white space, as JavaScript trim() leaves it. Used by private.listed_entries and private.is_panel_entry.';

-- The entries of a stored list, in order. An entry is a string or an object
-- with a string under "value". Anything else, and an empty name, is left out.
create or replace function private.listed_entries(p_list jsonb)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(e.name order by e.ord) filter (where e.name <> ''), '{}'::text[])
  from (
    select x.ord, private.listed_entry_name(case jsonb_typeof(x.item)
        when 'string' then x.item #>> '{}'
        when 'object' then case when jsonb_typeof(x.item -> 'value') = 'string' then x.item ->> 'value' end
      end) as name
    from jsonb_array_elements(case when jsonb_typeof(p_list) = 'array' then p_list else '[]'::jsonb end)
      with ordinality as x(item, ord)
  ) e
$$;
revoke all on function private.listed_entries(jsonb) from public, anon, authenticated;
grant execute on function private.listed_entries(jsonb) to service_role;
comment on function private.listed_entries(jsonb) is
  'The names in a biomarkers_list, in order, as listEntries in src/lib/resolve-test-fields.ts reads them.';

-- True when an entry names a panel ("Full Blood Count", "Liver Profile",
-- "20 Individual Allergens") and not one marker.
create or replace function private.is_panel_entry(p_name text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  with n as (
    select translate(private.listed_entry_name(coalesce(p_name, '')),
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') as v
  ), c as (
    -- The name without a bracket at its end: "Liver Profile (LFT)".
    select n.v, regexp_replace(n.v,
      '[ \t\n\v\f\r\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*\([^)]*\)[ \t\n\v\f\r\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*$', '') as core
    from n
  )
  select c.v <> '' and (
    c.v ~ '(?<![a-z0-9_])(full blood count|complete blood count|fbc)(?![a-z0-9_])'
    -- An entry that counts what is inside it: "20 Individual Allergens".
    or c.v ~ '^[0-9]+[ \t\n\v\f\r\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+([a-z0-9_-]+[ \t\n\v\f\r\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+){0,4}(allergens|types)$'
    or c.v ~ '(?<![a-z0-9_])panel(?![a-z0-9_])[^\n\r\u2028\u2029]*(?<![a-z0-9_])[0-9]+ components(?![a-z0-9_])'
    -- The entry is itself a panel's name, five words at most, with no joining
    -- word or sign: "Liver Profile", "UK allergy panel", "Allergy profile 4".
    or (
      c.core ~ '(?<![a-z0-9_])(profile|panel)([ \t\n\v\f\r\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+[0-9]+)?$'
      and c.core !~ '[+,;:/]|[ \t\n\v\f\r\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff][-–—][ \t\n\v\f\r\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]|(?<![a-z0-9_])(and|with|of|for|from|in|including|via)(?![a-z0-9_])'
      and cardinality(regexp_split_to_array(c.core, '[ \t\n\v\f\r\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+')) <= 5
    )
  )
  from c
$$;
revoke all on function private.is_panel_entry(text) from public, anon, authenticated;
grant execute on function private.is_panel_entry(text) to service_role;
comment on function private.is_panel_entry(text) is
  'True when a list entry names a panel, not one marker. The same rule as isPanelEntry in src/lib/resolve-test-fields.ts: both answer src/lib/__tests__/fixtures/panel-wording.json.';

-- The words for a list that names a panel, or empty. A number above the
-- entries counts what is inside the panels, so such a test keeps its number.
create or replace function private.listed_panel_label(p_list jsonb, p_count integer)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when s.panels = 0 or coalesce(p_count, 0) > s.listed then null
    when s.listed <= 3 then array_to_string(s.entries, ' + ')
    else s.listed || ' tests listed, including ' || s.panels
      || case when s.panels = 1 then ' panel' else ' panels' end
  end
  from (
    select l.entries, cardinality(l.entries) as listed,
      (select count(*) from unnest(l.entries) as e(name) where private.is_panel_entry(e.name)) as panels
    from (select private.listed_entries(p_list) as entries) l
  ) s
$$;
revoke all on function private.listed_panel_label(jsonb, integer) from public, anon, authenticated;
grant execute on function private.listed_panel_label(jsonb, integer) to service_role;
comment on function private.listed_panel_label(jsonb, integer) is
  'The words the site shows in place of a number when a list names a panel nobody has itemised: unified_provider_tests.panel_label. The same words as describeBiomarkers in src/lib/resolve-test-fields.ts.';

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
         pt.biomarker_count_qualifier, pt.measurement_type, pt.food_count,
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
      -- "Blood" alone does not say how it is taken. A clinic or a nurse draws
      -- it from a vein. With a home kit on sale too there are two ways. With a
      -- home kit alone the kind is not stated, so nothing is said.
      when l.sample_type ~* '^\s*(whole\s+)?blood(\s+sample)?\s*$' then
        case
          when l.clinic_visit_available is true or l.home_phlebotomy_option is true or l.home_phlebotomy_cost > 0
            then case when l.home_kit_available is true then 'multiple' else 'venous' end
        end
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
    -- A blood draw at a clinic whose fee the provider sets page by page and
    -- this page does not state. The buyer has to ask, and the total leaves it out.
    when best_fee is null and sells_clinic and is_blood and clinic_type = 'varies' then 'varies'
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
    else case when sells_clinic and is_blood and clinic_type = 'varies'
      then 'The provider does not state what it charges to take the blood sample for this test.' end
  end as collection_fee_note,
  coalesce(last_validated_at, scraped_at) as price_checked_at,
  -- As the provider's page last showed it. False is sold out. Empty is not known.
  in_stock,
  -- "up to", "over" or "at least", as the provider says beside its number.
  biomarker_count_qualifier,
  -- What the number counts: biomarkers, cancers, allergens, conditions, foods.
  measurement_type,
  food_count,
  -- The words for a list that names a panel nobody has itemised. Empty for the rest.
  private.listed_panel_label(biomarkers_list, biomarker_count) as panel_label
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
         lab_cqc_regulated, lab_iso15189, collection_fee_note, price_checked_at, in_stock,
         biomarker_count_qualifier, measurement_type, food_count, panel_label
  from cache.unified_provider_tests_mv_next;
  drop materialized view if exists cache.unified_provider_tests_mv;
  alter materialized view cache.unified_provider_tests_mv_next rename to unified_provider_tests_mv;
  alter index cache.unified_provider_tests_mv_next_id_key rename to unified_provider_tests_mv_id_key;
end $$;

comment on materialized view cache.unified_provider_tests_mv is
  'Precomputed rows behind public.unified_provider_tests. Refreshed by cache.refresh_unified_provider_tests() (pg_cron job refresh-catalogue-cache). Applies the anon RLS filter on provider_test_mapping (availability_status = available).';
comment on view public.unified_provider_tests is
  'One row per active provider test, read from cache.unified_provider_tests_mv. The copy refreshes within about a minute of any change to provider_tests, provider_test_mapping, provider_collection_fee_rules or provider_accreditations. The collection_fee columns and total_expected_cost describe the cheapest way to give the sample; self_arranged means total_expected_cost leaves the blood draw out and collection_fee_amount is the cheapest draw the provider sells. total_expected_cost comes from private.provider_test_expected_total(), which also writes provider_tests.total_expected_cost. lab_ukas_accredited, lab_cqc_regulated and lab_iso15189 are true when provider_accreditations shows that scheme for the provider (is_shown) and empty otherwise, never false. location_options is worked out from the row: a list of home_kit, clinic_visit and home_visit, empty when none is stated. in_stock is false when the provider showed the test as sold out and empty when not known; a sold-out test stays listed. sample_type never guesses from the word blood alone. collection_fee_type is varies when the provider states no fee for a blood draw it sells. biomarker_count_qualifier (up to, over, at least) belongs before biomarker_count. food_count is a number of foods, never of biomarkers. price_checked_at is when the 6-hourly sync last confirmed the row on the provider site.';

-- 4. Checks ----------------------------------------------------------------------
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
  select count(*) into v_bad from public.unified_provider_tests u
  join public.provider_tests t on t.id = u.id
  where (u.biomarker_count_qualifier, u.measurement_type, u.food_count)
    is distinct from (t.biomarker_count_qualifier, t.measurement_type, t.food_count);
  if v_bad > 0 then
    raise exception 'unified_provider_tests holds % rows whose count wording is not the stored one', v_bad;
  end if;
  select count(*) into v_bad from public.unified_provider_tests u
  join public.provider_tests t on t.id = u.id
  where u.panel_label is distinct from private.listed_panel_label(t.biomarkers_list, t.biomarker_count);
  if v_bad > 0 then
    raise exception 'unified_provider_tests holds % rows whose panel wording is not the one its list gives', v_bad;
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
