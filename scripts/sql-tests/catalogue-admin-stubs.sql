-- Stand-ins used by run-catalogue-admin.sh only. Never load into a real project.
-- supabase-stubs.sql creates provider_tests with an id, a provider and a name.
alter table public.provider_tests
  add column is_active boolean not null default true,
  add column biomarkers_list jsonb,
  add column biomarker_count integer,
  add column biomarker_count_qualifier text,
  add column biomarkers_not_stated boolean,
  add column updated_at timestamptz not null default now();
-- Production's BEFORE trigger takes known page labels out of a list.
create function public.strip_biomarker_junk() returns trigger language plpgsql as $$
declare v_clean jsonb;
begin
  select coalesce(jsonb_agg(e), '[]') into v_clean from jsonb_array_elements(new.biomarkers_list) e where e <> '"Malti"';
  if v_clean is distinct from new.biomarkers_list then
    new.biomarkers_list := v_clean;
    new.biomarker_count := jsonb_array_length(v_clean);
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger trg_strip_biomarker_junk before update of biomarkers_list on public.provider_tests
  for each row execute function public.strip_biomarker_junk();
create table public.scrape_runs (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null,
  metadata jsonb
);
create table public.admin_activity_log (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid,
  action text not null,
  resource_type text not null,
  resource_id text,
  resource_name text,
  old_value jsonb,
  new_value jsonb,
  success boolean,
  created_at timestamptz not null default now()
);
create table public.scrape_run_log (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'running',
  details jsonb,
  trigger_source text
);
create table public.tests_master (
  id uuid primary key default gen_random_uuid(),
  test_name text not null,
  is_active boolean not null default true
);
-- Every column production had on 30/12/2026.
create table public.provider_test_mapping (
  id uuid primary key default gen_random_uuid(),
  test_master_id uuid not null references public.tests_master (id) on delete cascade,
  provider_id text not null,
  provider_test_id text not null,
  provider_test_name text not null,
  provider_url text,
  current_price numeric,
  original_price numeric,
  discount_percentage integer,
  availability_status text default 'available'
    check (availability_status in ('available', 'out_of_stock', 'discontinued')),
  turnaround_time_days integer,
  sample_collection_method text,
  accreditations text[],
  last_scraped_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sample_type text,
  collection_method text,
  collection_fee_type text,
  collection_fee_amount numeric,
  clinical_review_type text,
  clinical_review_fee numeric,
  clinical_review_professional text,
  policy_source_url text,
  collection_fee_verification text default 'verified',
  clinical_review_verification text default 'verified',
  provider_test_uuid uuid references public.provider_tests (id) on delete cascade,
  constraint provider_test_mapping_test_master_id_provider_id_key unique (test_master_id, provider_id)
);
create unique index uq_provider_test_mapping_provider_master
  on public.provider_test_mapping (provider_id, test_master_id);
create index idx_provider_tests_provider_id on public.provider_tests (provider_id);
create index idx_provider_tests_goodbody on public.provider_tests (provider_id) where provider_id = 'goodbody-clinic';
