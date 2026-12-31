-- The tables Crux Control's figures read, on top of supabase-stubs.sql. Used
-- by run-control-figures.sh only. Columns match production on 29 December
-- 2026; columns no figure reads are left out.
alter table public.provider_tests
  add column url text, add column category text, add column price numeric,
  add column biomarker_count integer, add column biomarkers_list jsonb,
  add column is_active boolean not null default true,
  add column scraped_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();
create table public.provider_test_biomarkers (
  provider_test_id uuid not null, biomarker_id uuid, raw_label text not null
);
grant select on public.provider_test_biomarkers to authenticated;

-- Definition as in production.
create view public.biomarker_data_quality with (security_invoker = true) as
select id as provider_test_id, provider_id, test_name, url, biomarker_count,
  case when jsonb_typeof(biomarkers_list) = 'array' then jsonb_array_length(biomarkers_list) else 0 end as list_length,
  (select count(*) from public.provider_test_biomarkers b
   where b.provider_test_id = t.id and b.biomarker_id is null) as unresolved_labels,
  case
    when biomarkers_list is null or jsonb_typeof(biomarkers_list) <> 'array' or jsonb_array_length(biomarkers_list) = 0 then 'no_list'
    when exists (select 1 from jsonb_array_elements_text(t.biomarkers_list) e(l) where e.l ~* '^[0-9]+ biomarkers?$') then 'placeholder_label'
    when biomarker_count is distinct from jsonb_array_length(biomarkers_list) then 'count_mismatch'
    when exists (select 1 from public.provider_test_biomarkers b
      where b.provider_test_id = t.id and b.biomarker_id is null) then 'unresolved_labels'
    else 'ok'
  end as issue
from public.provider_tests t
where is_active;
grant select on public.biomarker_data_quality to authenticated;

create table public.provider_test_history (
  id uuid primary key default gen_random_uuid(), provider_test_id uuid,
  provider_id text not null, test_name text not null, price numeric,
  snapshot_at timestamptz not null default now()
);
create table public.system_health_state (
  check_id text primary key, label text not null, status text not null,
  detail text, consecutive_failures integer not null default 0,
  failing_since timestamptz, last_checked_at timestamptz not null default now()
);
create table public.tests_master (
  id uuid primary key default gen_random_uuid(), is_active boolean default true
);
create table public.provider_test_mapping (
  id uuid primary key default gen_random_uuid(), test_master_id uuid,
  availability_status text default 'available'
);
create table public.scrape_runs (
  id uuid primary key default gen_random_uuid(), provider_id text not null,
  scraper_function text not null, status text not null,
  started_at timestamptz not null default now()
);
create table public.soc_incidents (
  id uuid primary key default gen_random_uuid(), source text not null,
  severity text not null, status text not null
);
create table public.scraper_alerts (
  id uuid primary key default gen_random_uuid(), severity text not null,
  acknowledged boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.operational_alerts (
  id uuid primary key default gen_random_uuid(),
  is_resolved boolean not null default false,
  last_seen_at timestamptz not null default now()
);
create table public.edge_function_logs (
  id uuid primary key default gen_random_uuid(), function_name text not null,
  status text not null, http_status integer, duration_ms integer,
  error_message text, triggered_by text,
  created_at timestamptz not null default now()
);
create table public.protected_call_log (
  id uuid primary key default gen_random_uuid(), status text not null,
  created_at timestamptz not null default now()
);
create table public.csp_reports (
  id uuid primary key default gen_random_uuid(),
  received_at timestamptz not null default now()
);
create table public.role_audit_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create table public.security_scan_snapshots (
  id uuid primary key default gen_random_uuid(),
  total_findings integer not null default 0,
  error_count integer not null default 0, warn_count integer not null default 0,
  has_diff boolean not null default false, acknowledged_at timestamptz,
  scanned_at timestamptz not null default now()
);
create table public.affiliate_clicks (
  click_id uuid primary key default gen_random_uuid(), traffic_flag text,
  source_page text, clicked_at timestamptz not null default now()
);
create table public.api_rate_limits (
  id uuid primary key default gen_random_uuid(), endpoint text not null,
  client_key text not null, request_count integer not null default 1,
  window_start timestamptz not null default now()
);
create table cron.job_run_details (
  runid bigserial primary key, jobid bigint, status text,
  start_time timestamptz not null default now()
);
