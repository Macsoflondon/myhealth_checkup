-- Restored verbatim from supabase_migrations.schema_migrations (version 20261216113933, name unified_provider_tests_precomputed_listing).
-- md5 of the recorded statements: 10a110a1cfd2cb1dbae273b8ee23dd1f
-- Production already records this version as applied, so the migration runner never
-- re-runs it there. It runs only when a database is built from scratch (preview
-- branches, local development). See docs/MIGRATION_RECONCILIATION.md.

-- Precomputed public test listing.
--
-- public.unified_provider_tests used to compute two per-row lookups (mapping and
-- collection-fee rule) on every request. It now reads a materialised copy,
-- cache.unified_provider_tests_mv, with the same 38 columns in the same order.
--
-- Freshness: statement-level triggers on the three source tables record a change
-- marker. The pg_cron job refresh-catalogue-cache runs every minute, claims the
-- committed markers and refreshes the copy concurrently, so readers never block.
-- A marker from a transaction that commits after a refresh stays behind and
-- triggers the next run. The copy is also refreshed at least once an hour.
--
-- Row visibility: the view was security_invoker, so anon and authenticated only
-- saw provider_test_mapping rows with availability_status = 'available' (RLS).
-- The copy applies that same filter, so every role reads what the public sees.

create schema if not exists cache;
comment on schema cache is
  'Precomputed read models behind public views. Not exposed through the Data API.';
revoke all on schema cache from public;
grant usage on schema cache to anon, authenticated, service_role;

create materialized view cache.unified_provider_tests_mv as
with j as (
  select pt.id, pt.provider_id, pt.test_name, pt.description, pt.price, pt.original_price, pt.discount_percentage,
         pt.is_addon, pt.canonical_category, pt.sample_type, pt.collection_method, pt.collection_fee_type,
         pt.collection_fee_amount, pt.clinical_review_type, pt.clinical_review_fee, pt.biomarker_count,
         pt.biomarkers_list, pt.turnaround_days_text, pt.url, pt.url_verified, pt.image_url, pt.is_popular,
         pt.popularity_rank, pt.scraped_at, pt.updated_at, pt.home_kit_available, pt.clinic_visit_available,
         pt.location_options, pt.lab_ukas_accredited, pt.lab_cqc_regulated, pt.lab_iso15189, pt.last_validated_at,
         m.sample_type as m_sample_type, m.collection_method as m_collection_method,
         m.collection_fee_type as m_collection_fee_type, m.collection_fee_amount as m_collection_fee_amount,
         m.clinical_review_type as m_clinical_review_type, m.clinical_review_fee as m_clinical_review_fee
  from public.provider_tests pt
  left join lateral (
    select m2.sample_type, m2.collection_method, m2.collection_fee_type, m2.collection_fee_amount,
           m2.clinical_review_type, m2.clinical_review_fee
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
), s as (
  select j.*,
    coalesce(j.m_sample_type,
      case
        when j.sample_type is null then null::text
        when lower(j.sample_type) like '%capillary%' or lower(j.sample_type) like '%quickdraw%' then 'capillary'
        when lower(j.sample_type) like '%nail%' then 'nail'
        when lower(j.sample_type) like '%venous%' and (lower(j.sample_type) like '%urine%' or lower(j.sample_type) like '%swab%') then 'multiple'
        when lower(j.sample_type) like '%urine%' and lower(j.sample_type) like '%swab%' then 'urine_or_swab'
        when lower(j.sample_type) like '%finger%' and (lower(j.sample_type) like '%venous%' or lower(j.sample_type) like '%blood%') then 'multiple'
        when lower(j.sample_type) like '%finger%' then 'finger_prick'
        when lower(j.sample_type) like '%venous%' then 'venous'
        when lower(j.sample_type) like '%blood%' then 'venous'
        when lower(j.sample_type) like '%saliva%' then 'saliva'
        when lower(j.sample_type) like '%stool%' then 'stool'
        when lower(j.sample_type) like '%urine%' then 'urine'
        when lower(j.sample_type) like '%swab%' then 'buccal_swab'
        else 'multiple'
      end) as norm_sample_type
  from j
), f as (
  select s.*,
    fr.provider_id is not null as has_fee_rule,
    fr.fee_type as rule_fee_type,
    fr.fee_amount as rule_fee_amount,
    fr.note as rule_fee_note
  from s
  left join lateral (
    select r.provider_id, r.fee_type, r.fee_amount, r.note
    from public.provider_collection_fee_rules r
    where r.provider_id = s.provider_id
      and (s.norm_sample_type is null or s.norm_sample_type = any (array['venous', 'finger_prick', 'capillary', 'multiple']))
      and (r.route = 'any' or r.route = case
            when coalesce(s.home_kit_available, false) then 'home_kit'
            when coalesce(s.clinic_visit_available, false) then 'clinic_only'
            else null::text
          end)
    order by (r.route = 'any')
    limit 1
  ) fr on true
), c as (
  select f.*,
    case when f.has_fee_rule then f.rule_fee_type else coalesce(f.collection_fee_type, f.m_collection_fee_type) end as eff_collection_fee_type,
    case when f.has_fee_rule then f.rule_fee_amount else coalesce(f.collection_fee_amount, f.m_collection_fee_amount) end as eff_collection_fee_amount
  from f
)
select
  id,
  provider_id,
  case provider_id
    when 'sports-blood-tests' then 'EDGE'
    when 'randox' then 'Randox Health'
    when 'medichecks' then 'Medichecks'
    when 'thriva' then 'Thriva'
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
    when 'genetic-testing' then 'Genetic Testing'
    when 'hormones' then 'Hormones & Endocrine'
    else 'Other'
  end as body_system,
  norm_sample_type as sample_type,
  sample_type as sample_type_raw,
  coalesce(collection_method, m_collection_method) as collection_method,
  eff_collection_fee_type as collection_fee_type,
  eff_collection_fee_amount::numeric(6,2) as collection_fee_amount,
  coalesce(clinical_review_type, m_clinical_review_type) as clinical_review_type,
  coalesce(clinical_review_fee, m_clinical_review_fee) as clinical_review_fee,
  coalesce(price, 0::numeric)
    + case when eff_collection_fee_type = any (array['fixed', 'from']) then coalesce(eff_collection_fee_amount, 0::numeric) else 0::numeric end
    + case
        when coalesce(clinical_review_type, m_clinical_review_type) is not null
         and coalesce(clinical_review_type, m_clinical_review_type) <> all (array['optional', 'not_included', 'not_available'])
        then coalesce(coalesce(clinical_review_fee, m_clinical_review_fee), 0::numeric)
        else 0::numeric
      end as total_expected_cost,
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
  location_options,
  lab_ukas_accredited,
  lab_cqc_regulated,
  lab_iso15189,
  case when has_fee_rule then rule_fee_note else null::text end as collection_fee_note,
  coalesce(last_validated_at, scraped_at) as price_checked_at
from c
with data;

create unique index unified_provider_tests_mv_id_key on cache.unified_provider_tests_mv (id);
analyze cache.unified_provider_tests_mv;

revoke all on cache.unified_provider_tests_mv from public, anon, authenticated, service_role;
grant select on cache.unified_provider_tests_mv to anon, authenticated, service_role;

comment on materialized view cache.unified_provider_tests_mv is
  'Precomputed rows behind public.unified_provider_tests. Refreshed by cache.refresh_unified_provider_tests() (pg_cron job refresh-catalogue-cache). Applies the anon RLS filter on provider_test_mapping (availability_status = available).';

create or replace view public.unified_provider_tests
with (security_invoker = true) as
select id, provider_id, provider_name, test_name, description, price, original_price, discount_percentage,
       is_addon, category_primary, body_system, sample_type, sample_type_raw, collection_method,
       collection_fee_type, collection_fee_amount, clinical_review_type, clinical_review_fee,
       total_expected_cost, biomarker_count, biomarkers_list, biomarkers_listed, turnaround_days_text,
       url, url_verified, image_url, is_popular, popularity_rank, scraped_at, updated_at,
       home_kit_available, clinic_visit_available, location_options, lab_ukas_accredited,
       lab_cqc_regulated, lab_iso15189, collection_fee_note, price_checked_at
from cache.unified_provider_tests_mv;

comment on view public.unified_provider_tests is
  'One row per active provider test, read from cache.unified_provider_tests_mv. The copy refreshes within about a minute of any change to provider_tests, provider_test_mapping or provider_collection_fee_rules. Collection fees come from provider_collection_fee_rules when a rule matches, otherwise from the row or its mapping. price_checked_at is when the 6-hourly sync last confirmed the row on the provider site.';

-- Change markers. Insert-only from triggers; the refresh job deletes the rows it claims.
create table if not exists cache.catalogue_changes (
  id bigint generated always as identity primary key,
  source text not null,
  changed_at timestamptz not null default now()
);
alter table cache.catalogue_changes enable row level security;
revoke all on cache.catalogue_changes from public, anon, authenticated, service_role;
comment on table cache.catalogue_changes is
  'One row per writing statement on a source table of cache.unified_provider_tests_mv. Claimed and deleted by cache.refresh_unified_provider_tests().';

-- Refresh bookkeeping (single row).
create table if not exists cache.catalogue_refresh_state (
  id smallint primary key default 1 check (id = 1),
  refreshed_at timestamptz,
  last_duration_ms integer,
  last_change_count bigint,
  refresh_count bigint not null default 0
);
alter table cache.catalogue_refresh_state enable row level security;
revoke all on cache.catalogue_refresh_state from public, anon, authenticated, service_role;
insert into cache.catalogue_refresh_state (id, refreshed_at, last_duration_ms, last_change_count, refresh_count)
values (1, now(), null, 0, 0)
on conflict (id) do nothing;
comment on table cache.catalogue_refresh_state is
  'When cache.unified_provider_tests_mv was last refreshed, how long it took and how many change markers it claimed.';

create or replace function cache.note_catalogue_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into cache.catalogue_changes (source) values (tg_table_name || ':' || lower(tg_op));
  return null;
end;
$$;
revoke all on function cache.note_catalogue_change() from public, anon, authenticated, service_role;
comment on function cache.note_catalogue_change() is
  'Statement trigger: records that a source table of cache.unified_provider_tests_mv changed.';

drop trigger if exists catalogue_cache_mark_change on public.provider_tests;
create trigger catalogue_cache_mark_change
  after insert or update or delete or truncate on public.provider_tests
  for each statement execute function cache.note_catalogue_change();

drop trigger if exists catalogue_cache_mark_change on public.provider_test_mapping;
create trigger catalogue_cache_mark_change
  after insert or update or delete or truncate on public.provider_test_mapping
  for each statement execute function cache.note_catalogue_change();

drop trigger if exists catalogue_cache_mark_change on public.provider_collection_fee_rules;
create trigger catalogue_cache_mark_change
  after insert or update or delete or truncate on public.provider_collection_fee_rules
  for each statement execute function cache.note_catalogue_change();

create or replace function cache.refresh_unified_provider_tests(p_force boolean default false)
returns text
language plpgsql
set search_path = ''
set work_mem = '16MB'
as $$
declare
  v_started timestamptz := clock_timestamp();
  v_changes bigint;
  v_last timestamptz;
  v_ms integer;
begin
  -- One refresh at a time. A second caller returns instead of queueing.
  if not pg_try_advisory_xact_lock(hashtextextended('cache.refresh_unified_provider_tests', 0)) then
    return 'skipped: another refresh is running';
  end if;

  -- Claim every committed marker. This statement's snapshot is older than the
  -- refresh below, so every claimed change is in the new copy. Markers that
  -- commit later are not visible here, stay behind and trigger the next run.
  -- The WHERE clause keeps pg-safeupdate satisfied.
  with claimed as (
    delete from cache.catalogue_changes where true returning 1
  )
  select count(*) into v_changes from claimed;

  select s.refreshed_at into v_last from cache.catalogue_refresh_state s where s.id = 1;

  if v_changes = 0 and not p_force and v_last > now() - interval '1 hour' then
    return 'unchanged';
  end if;

  refresh materialized view concurrently cache.unified_provider_tests_mv;

  v_ms := round(extract(epoch from clock_timestamp() - v_started) * 1000)::integer;

  insert into cache.catalogue_refresh_state as s (id, refreshed_at, last_duration_ms, last_change_count, refresh_count)
  values (1, v_started, v_ms, v_changes, 1)
  on conflict (id) do update
    set refreshed_at = excluded.refreshed_at,
        last_duration_ms = excluded.last_duration_ms,
        last_change_count = excluded.last_change_count,
        refresh_count = s.refresh_count + 1;

  return format('refreshed: %s change marker(s), %s ms', v_changes, v_ms);
end;
$$;
revoke all on function cache.refresh_unified_provider_tests(boolean) from public, anon, authenticated, service_role;
comment on function cache.refresh_unified_provider_tests(boolean) is
  'Refreshes cache.unified_provider_tests_mv when change markers exist, when forced, or when the last refresh is over an hour old. Run every minute by pg_cron job refresh-catalogue-cache.';

select cron.schedule('refresh-catalogue-cache', '* * * * *', 'select cache.refresh_unified_provider_tests()');

-- The copy must hold exactly one row per active provider test.
do $$
declare
  v_active bigint;
  v_copy bigint;
  v_view bigint;
begin
  select count(*) into v_active from public.provider_tests where is_active = true;
  select count(*) into v_copy from cache.unified_provider_tests_mv;
  select count(*) into v_view from public.unified_provider_tests;
  if v_copy <> v_active or v_view <> v_active then
    raise exception 'unified_provider_tests copy mismatch: active %, copy %, view %', v_active, v_copy, v_view;
  end if;
end $$;
