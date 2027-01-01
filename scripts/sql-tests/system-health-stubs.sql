-- Stand-ins used by run-system-health.sh only. Never load into a real project.
-- Stand-ins for the Supabase pieces the health check touches.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
-- What a table or function of production starts with (pg_default_acl, 01/01/2027).
-- Without it, a migration that forgets to close a new one passes here.
alter default privileges in schema public grant select, references, trigger, truncate on tables to anon;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

create schema net;
create sequence net.req_seq;
create table net.requests (id bigint primary key, method text, url text, body jsonb, headers jsonb);
create table net._http_response (
  id bigint primary key, status_code int, headers jsonb, content text,
  timed_out boolean default false, error_msg text, created timestamptz default now()
);
create function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language plpgsql as $$
declare v bigint := nextval('net.req_seq');
begin insert into net.requests values (v, 'GET', url, null, headers); return v; end $$;
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language plpgsql as $$
declare v bigint := nextval('net.req_seq');
begin insert into net.requests values (v, 'POST', url, body, headers); return v; end $$;

create schema cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
-- runid rises with start time, as in pg_cron (migration 20261216023436 reads it).
create table cron.job_run_details (jobid bigint, status text, start_time timestamptz, return_message text, runid bigserial primary key, end_time timestamptz);
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (job_name, schedule, command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
  returning jobid $$;
create function cron.unschedule(job_name text) returns boolean language sql as $$
  delete from cron.job where jobname = job_name returning true $$;

create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('test.jwt', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated;
create type public.app_role as enum ('admin', 'user');
create function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql stable as $$
  select _user_id = '00000000-0000-4000-8000-00000000000a' and _role = 'admin' $$;
create schema private;
create function private.provider_accreditation_shown(p_provider_id text, p_scheme text) returns boolean language sql stable as $$
  select case when p_provider_id = 'randox' and p_scheme = 'ukas' then true end $$;
create schema vault;
create table vault.secrets (name text primary key);
insert into vault.secrets values ('service_role_key');

-- Alert delivery. The stub answers as the real function does: it records what
-- became of the email. stub_mail.mode: sent, refused, silent (no answer) or raise.
create table public.stub_mail (mode text);
insert into public.stub_mail values ('sent');
create table public.sent_alerts (id serial, url text, body jsonb, at timestamptz default clock_timestamp());
create function public.call_edge_with_service_role(p_url text, p_body jsonb default '{}') returns bigint language plpgsql as $$
declare v_mode text := (select mode from public.stub_mail); v_id bigint;
begin
  if v_mode = 'raise' then raise exception 'Missing Vault secret: service_role_key'; end if;
  insert into public.sent_alerts (url, body) values (p_url, p_body) returning id into v_id;
  if to_regclass('public.alert_deliveries') is not null and v_mode <> 'silent' then
    insert into public.alert_deliveries (alert_type, subject, outcome, recipients, error)
    values (p_body ->> 'alert_type', p_body ->> 'subject', v_mode, case when v_mode = 'sent' then 1 else 0 end,
      case when v_mode = 'refused' then '1 of 1 not accepted: HTTP 403' end);
  end if;
  return v_id;
end $$;

create table public.scrape_runs (provider_id text, status text, started_at timestamptz, tests_seen integer default 12, errors jsonb default '[]',
  scraper_function text not null default 'mhc-shopify-sync', metadata jsonb default '{}');
-- Holds one provider's name, so the others show their id as words.
create table public.provider_metadata (slug text, provider_name text);
insert into public.provider_metadata values ('sports-blood-tests', 'EDGE'), ('lola-health', ' ');
create table public.os_plugin_settings (plugin_id text primary key, enabled boolean);
create table public.os_plugin_sync_log (plugin_id text, status text, started_at timestamptz, message text, trigger text not null default 'cron');
create table public.edge_function_logs (function_name text, status text, http_status integer, duration_ms integer, error_message text, triggered_by text, created_at timestamptz default now());
create table public.scrape_run_log (id uuid default gen_random_uuid(), started_at timestamptz, completed_at timestamptz, status text, trigger_source text, details jsonb);
create table public.provider_blog_posts (provider_id text, last_seen_at timestamptz);
-- Read by the later rules. The two private functions stand in for the ones that
-- run-provider-record.sh tests: here a test's total is its price, and one
-- provider holds one accreditation.
create table public.provider_tests (id uuid primary key default gen_random_uuid(), provider_id text, price numeric,
  total_expected_cost numeric, is_active boolean default true, last_validated_at timestamptz, scraped_at timestamptz,
  lab_ukas_accredited boolean, lab_cqc_regulated boolean, lab_iso15189 boolean);
create function private.provider_test_total_for(p_test public.provider_tests) returns numeric language sql stable as $$ select p_test.price $$;
create table public.engine_freezes (path text primary key, reason text, active boolean not null default true,
  created_at timestamptz not null default now(), unfrozen_at timestamptz);
create table public.consumer_complaints (id uuid primary key default gen_random_uuid(), notified_at timestamptz,
  first_seen_at timestamptz, created_at timestamptz not null default now());
create table public.mhc_feed_requests (feed_url text primary key, request_id bigint, requested_at timestamptz);
create table public.ai_operation_logs (job_type text, model text, success boolean, error_type text, error_message text, metadata jsonb default '{}', created_at timestamptz default now());
create table public.security_alert_recipients (id uuid primary key, email text, enabled boolean default true, alert_types text[]);
insert into public.security_alert_recipients values
  ('de25b525-3e2f-4fa3-bb7f-06541a7661c3', 'owner@example.test', true, '{system_down,system_recovered}'),
  ('11111111-1111-4111-8111-111111111111', 'other@example.test', false, '{cron_failure}');
create table public.audit_retention_policy (source text primary key, time_column text, retention_days integer, notes text);
create schema cache;
create table cache.catalogue_refresh_state (id integer primary key, refreshed_at timestamptz);

create table public.cron_run_log (
  id uuid primary key default gen_random_uuid(), job_name text not null, started_at timestamptz not null default now(),
  finished_at timestamptz, duration_ms integer, status text not null check (status in ('running', 'success', 'error')),
  rows_affected integer, error_message text);
create function public.notify_cron_run_failure() returns trigger language plpgsql as $$
begin insert into public.sent_alerts (url, body) values ('trigger', to_jsonb(new)); return new; end $$;
create trigger trg_cron_run_log_notify_failure after insert or update of status on public.cron_run_log
  for each row when (new.status = 'error') execute function public.notify_cron_run_failure();
create table public.scraper_alerts (
  id uuid primary key default gen_random_uuid(), provider_id text not null, alert_type text not null,
  severity text not null default 'warning', message text not null, current_count integer, expected_min integer,
  created_at timestamptz not null default now(),
  constraint scraper_alerts_alert_type_check check (alert_type = any (array['below_floor','sudden_drop','scrape_failed','no_data','broken_url'])));
create table public.protected_call_log (
  id uuid primary key default gen_random_uuid(), caller_id uuid, function_name text not null, status text not null,
  ip_address text, created_at timestamptz not null default now());

-- Answer every pending probe: site probes by URL, the AI probe by method.
create function public.fake_answer(p_site_status int, p_site_body text, p_ai_status int, p_www_status int default null, p_www_body text default null)
returns void language sql as $$
  insert into net._http_response (id, status_code, headers, content)
  select r.id,
    case when r.method = 'POST' then p_ai_status
         when r.url like 'https://www.%' and p_www_status is not null then p_www_status
         else p_site_status end,
    '{}'::jsonb,
    case when r.method = 'POST' then '{"error":"AI recommendation service is not configured"}'
         when r.url like 'https://www.%' and p_www_body is not null then p_www_body
         else p_site_body end
  from net.requests r
  where r.url not like '%security-alert-notify%'
    and not exists (select 1 from net._http_response x where x.id = r.id)
$$;

create function public.check_that(cond boolean, what text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', what; end if;
  raise notice 'ok: %', what;
end $$;
-- Moves everything that has happened further into the past.
create function public.time_passes(p interval) returns void language plpgsql as $$
begin
  update public.system_health_state set last_alerted_at = last_alerted_at - p, failing_since = failing_since - p,
    last_checked_at = last_checked_at - p, last_run_at = last_run_at - p;
  update private.alert_email_log set last_sent_at = last_sent_at - p;
  update private.cron_failure_alert_log set last_alerted_at = last_alerted_at - p;
  update public.alert_deliveries set created_at = created_at - p;
  update cron.job_run_details set start_time = start_time - p;
  update public.edge_function_logs set created_at = created_at - p;
  update public.scrape_runs set started_at = started_at - p;
  update public.scrape_run_log set started_at = started_at - p;
  update public.cron_run_log set started_at = started_at - p;
  update public.ai_operation_logs set created_at = created_at - p;
  update public.system_health_probes set requested_at = requested_at - p;
end $$;
