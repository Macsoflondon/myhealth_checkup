-- Stand-ins for the older tables beside the personal health record, for run-phr-record.sh
-- on a throwaway database. Each holds only the columns the record's migrations name: the
-- record's own tables come from the real files. Never run this on a real database.

alter table public.audit_logs
  add column old_data jsonb, add column purpose text, add column data_classification text;

-- Signed-in users have two-factor on when a verified factor exists.
create table auth.mfa_factors (id uuid primary key, user_id uuid not null, status text not null);

create schema storage;
grant usage on schema storage to authenticated, service_role;
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;

create table public.biomarker_hub (id uuid primary key default gen_random_uuid());
create table public.clinical_reference_ranges (id uuid primary key default gen_random_uuid());

do $$
declare t text;
begin
  foreach t in array array['clinical_gp_notifications', 'fhir_export_jobs', 'test_results',
    'health_insights', 'user_health_scores', 'user_health_data', 'health_queries',
    'biomarker_readings', 'uploaded_test_results', 'user_consents'] loop
    execute format('create table public.%I (id uuid primary key default gen_random_uuid(), user_id uuid)', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create function public.update_updated_at_column() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
