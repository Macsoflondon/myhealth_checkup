-- The parts of production the collection routes migration touches, for a
-- throwaway database: roles, pg_cron's schedule(), the three source tables
-- (columns and defaults as they stood on 28/12/2026) and provider_metadata.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
-- What a table or function of production starts with (pg_default_acl, 01/01/2027).
-- Without it, a migration that forgets to close a new one passes here.
alter default privileges in schema public grant select, references, trigger, truncate on tables to anon;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

create schema cron;
create function cron.schedule(text, text, text) returns bigint language sql as 'select 1::bigint';

create table public.provider_tests (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null,
  provider_test_id text,
  test_name text not null,
  description text,
  price numeric,
  original_price numeric,
  discount_percentage integer,
  is_active boolean default true,
  is_addon boolean default false,
  canonical_category text,
  sample_type text,
  collection_method text,
  collection_fee_type text,
  collection_fee_amount numeric(6,2),
  collection_fee numeric,
  home_kit_available boolean default true,
  clinic_visit_available boolean default false,
  home_phlebotomy_option boolean default false,
  home_phlebotomy_cost numeric(10,2) default 0.00,
  clinic_phlebotomy_cost numeric(10,2) default 0.00,
  clinical_review_type text,
  clinical_review_fee numeric(6,2),
  gp_review_included boolean,
  total_expected_cost numeric(10,2),
  biomarker_count integer,
  biomarkers_list jsonb,
  turnaround_days integer,
  turnaround_days_text text,
  gender_specific text,
  url text,
  url_verified boolean,
  image_url text,
  is_popular boolean,
  popularity_rank integer,
  location_options jsonb,
  lab_ukas_accredited boolean,
  lab_cqc_regulated boolean,
  lab_iso15189 boolean,
  last_validated_at timestamptz,
  scraped_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table public.provider_test_mapping (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null,
  provider_test_id text,
  provider_test_uuid uuid,
  availability_status text default 'available',
  sample_type text,
  collection_method text,
  collection_fee_type text,
  collection_fee_amount numeric(6,2),
  clinical_review_type text,
  clinical_review_fee numeric(6,2),
  updated_at timestamptz default now()
);

create table public.provider_metadata (slug text primary key, provider_name text);
grant select on public.provider_tests, public.provider_test_mapping to anon, authenticated, service_role;
