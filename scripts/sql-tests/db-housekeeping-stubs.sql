-- The tables, rules and jobs the housekeeping migrations change, as production
-- held them on 31/12/2026. Loaded after supabase-stubs.sql by
-- run-db-housekeeping.sh only. Never load into a real project.
create table public.audit_retention_policy (
  source text primary key, time_column text not null default 'created_at',
  retention_days integer not null check (retention_days > 0),
  notes text, updated_at timestamptz not null default now()
);
insert into public.audit_retention_policy (source, time_column, retention_days, notes) values
  ('admin_activity_log', 'created_at', 400, 'Admin console actions'),
  ('ai_operation_logs', 'created_at', 730, 'AI cost/latency; partitioned by year'),
  ('alert_deliveries', 'created_at', 400, 'Alert emails'),
  ('audit_logs', 'created_at', 400, 'GDPR data-access log'),
  ('cron_run_log', 'started_at', 90, 'Cron job runs'),
  ('csp_reports', 'received_at', 30, 'CSP violation reports'),
  ('edge_function_logs', 'created_at', 90, 'Function runtime telemetry'),
  ('protected_call_log', 'created_at', 90, 'Protected fn calls incl. denies'),
  ('role_audit_log', 'created_at', 365, 'Role grants/revokes'),
  ('soc_incident_events', 'created_at', 365, null),
  ('web_vitals', 'created_at', 90, null);
alter table public.audit_retention_policy enable row level security;
create policy "admins manage retention policy" on public.audit_retention_policy for all to authenticated
  using (has_role((select auth.uid()), 'admin')) with check (has_role((select auth.uid()), 'admin'));
grant all on public.audit_retention_policy to service_role;
grant select on public.audit_retention_policy to authenticated;

do $$ declare t text; begin
  foreach t in array array['admin_activity_log', 'alert_deliveries', 'edge_function_logs', 'protected_call_log',
    'role_audit_log', 'soc_incident_events', 'web_vitals', 'health_queries'] loop
    execute format('create table public.%I (id bigserial primary key, note text, created_at timestamptz not null default now())', t);
  end loop;
end $$;
create table public.ai_operation_logs (id bigserial, note text, created_at timestamptz not null) partition by range (created_at);
create table public.ai_operation_logs_old partition of public.ai_operation_logs for values from (minvalue) to ('2026-01-01');
create table public.ai_operation_logs_new partition of public.ai_operation_logs for values from ('2026-01-01') to (maxvalue);
create table public.cron_run_log (
  id uuid primary key default gen_random_uuid(), job_name text not null,
  started_at timestamptz not null default now(), finished_at timestamptz, duration_ms integer,
  status text not null, rows_affected integer, error_message text
);
create table public.csp_reports (id bigserial primary key, note text, received_at timestamptz not null default now());
create table public.scrape_runs (id uuid primary key default gen_random_uuid(), provider_id text, note text, started_at timestamptz not null default now());
create table public.provider_test_history (
  id bigserial primary key, note text, snapshot_at timestamptz not null default now(),
  scrape_run_id uuid references public.scrape_runs (id) on delete set null
);
create index idx_pth_snapshot_at on public.provider_test_history (snapshot_at desc);
create table public.security_scan_snapshots (
  id bigserial primary key, note text, has_diff boolean not null default false,
  acknowledged_at timestamptz, scanned_at timestamptz not null default now()
);
create table public.provider_image_audit (
  id bigserial primary key, note text, run_id uuid not null, checked_at timestamptz not null default now()
);
create table public.mhc_manual_runs (id bigserial primary key, note text, requested_at timestamptz not null default now());
create table public.recommendation_history (id bigserial primary key, note text, data_retention_expiry timestamptz default now() + interval '90 days');
create table public.api_rate_limits (endpoint text not null, window_start timestamptz not null);
create table public.affiliate_click_rate_limits (ip_hash text not null, window_start timestamptz not null);
create table public.biomarker_hub (id bigserial primary key, created_at timestamptz not null default now());

create table cron.job_run_details (runid bigserial primary key, start_time timestamptz, end_time timestamptz);

create function public.cleanup_csp_reports() returns void language sql as 'select';
create function public.cleanup_cron_run_log() returns void language sql as 'select';
create function public.cleanup_protected_call_log() returns void language sql as 'select';
create function public.cleanup_role_audit_log() returns void language sql as 'select';
create function public.cleanup_old_health_queries() returns void language sql as 'select';
create function public.cleanup_expired_recommendations() returns void language sql as 'select';
create function public.cleanup_old_rate_limits() returns void language sql as 'select';

-- The live body of 31/12/2026.
create function public.run_logged_cleanup(_job_name text, _sql text) returns uuid
language plpgsql security definer set search_path to 'public' as $function$
declare
  _log_id uuid;
  _start  timestamptz := clock_timestamp();
  _rows   integer;
begin
  insert into public.cron_run_log(job_name, started_at, status)
  values (_job_name, _start, 'running')
  returning id into _log_id;
  begin
    execute _sql;
    get diagnostics _rows = row_count;
    update public.cron_run_log
       set finished_at = clock_timestamp(),
           duration_ms = (extract(epoch from clock_timestamp() - _start) * 1000)::integer,
           status = 'success', rows_affected = _rows
     where id = _log_id;
  exception when others then
    update public.cron_run_log
       set finished_at = clock_timestamp(),
           duration_ms = (extract(epoch from clock_timestamp() - _start) * 1000)::integer,
           status = 'error', error_message = sqlerrm
     where id = _log_id;
  end;
  return _log_id;
end;
$function$;

insert into cron.job (jobname, schedule, command) values
  ('cleanup-protected-call-log', '15 3 * * *', 'SELECT public.cleanup_protected_call_log();'),
  ('cleanup-role-audit-log', '30 3 * * *', 'SELECT public.cleanup_role_audit_log();'),
  ('cleanup-csp-reports-weekly', '15 3 * * 0', 'x'),
  ('cleanup-rate-limits-hourly', '5 * * * *', 'x'),
  ('cleanup-cron-log-weekly', '30 3 * * 0', 'select public.cleanup_cron_run_log();'),
  ('apply-audit-retention-weekly', '15 3 * * 0', 'x'),
  ('affiliate-clicks-retention', '40 3 * * *', 'delete from public.affiliate_clicks where clicked_at < now() - interval ''24 months'''),
  ('os-plugin-sync-log-retention', '50 3 * * *', 'x'),
  ('cleanup-cron-run-details-weekly', '45 3 * * 0', 'x'),
  ('cleanup-edge-function-logs-weekly', '55 3 * * 0', 'x');

-- The catalogue tables: the older, wider lists of providers.
create function public.is_listed_provider(p_provider_id text) returns boolean
language sql immutable set search_path to '' as $function$
  select p_provider_id in ('medichecks', 'randox', 'goodbody-clinic', 'lola-health',
    'london-medical-laboratory', 'london-health-company', 'medical-diagnosis', 'clinilabs',
    'sports-blood-tests')
$function$;
alter table public.provider_tests add column last_validated_at timestamptz,
  add constraint provider_tests_valid_provider_id check (provider_id = any (array['medichecks', 'thriva', 'randox', 'tuli-health', 'clinilabs']));
create index idx_provider_tests_last_validated_at on public.provider_tests (last_validated_at desc nulls last);
create table public.provider_test_mapping (
  id bigserial primary key, provider_id text not null
    constraint provider_test_mapping_valid_provider_id check (provider_id = any (array['medichecks', 'thriva', 'randox']))
);
insert into public.provider_tests (id, provider_id, test_name)
  values ('00000000-0000-0000-0000-000000000001', 'randox', 'Listed');
insert into public.provider_test_mapping (provider_id) values ('medichecks');

create table public.user_profiles (id uuid primary key default gen_random_uuid(), first_name text);
create function public.log_data_access() returns trigger language plpgsql security definer set search_path to '' as $function$
BEGIN
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
  VALUES (auth.uid(), TG_OP, TG_TABLE_NAME, NEW.id, to_jsonb(NEW));
  RETURN NEW;
END;
$function$;
create trigger audit_user_profiles_changes after insert or delete or update on public.user_profiles
  for each row execute function public.log_data_access();
create table public.health_insights (
  id bigserial primary key, user_id uuid not null references auth.users (id) on delete cascade,
  created_by uuid constraint health_insights_created_by_fkey references auth.users (id)
);
