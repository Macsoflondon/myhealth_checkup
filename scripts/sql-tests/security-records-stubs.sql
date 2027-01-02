-- Stand-ins for run-security-records.sh only. Never load into a real project.
--
-- Each table, policy, grant and function below is what production held on
-- 30/12/2026, before the migrations 20261231224504 to 20261231224514 (read
-- with pg_policies, pg_class.relacl and pg_get_functiondef). The migrations
-- under test then run on top, so a check that passes here passes for the
-- same reason it will on production.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
grant usage on schema public to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key);
-- The sign-in service's sessions and what leaves with one. The service role
-- holds no right on either (read on live, 01/01/2027).
create table auth.sessions (id uuid primary key, user_id uuid not null references auth.users (id) on delete cascade);
create table auth.refresh_tokens (id bigserial primary key, session_id uuid references auth.sessions (id) on delete cascade);
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;

create schema private;
grant usage on schema private to authenticated, service_role;
create schema extensions;
grant usage on schema extensions to public;

create type public.app_role as enum ('admin', 'moderator', 'user');
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role public.app_role not null,
  unique (user_id, role)
);
create table public.user_profiles (user_id uuid primary key, account_status text default 'active');
alter table public.user_roles enable row level security;
alter table public.user_profiles enable row level security;

-- private.has_role and its public wrapper, as migration 20261228092720 left them.
create function private.has_role(_user_id uuid, _role public.app_role)
returns boolean language plpgsql stable security definer set search_path to 'public' as $function$
DECLARE
  _has boolean;
  _aal text;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  ) INTO _has;

  IF NOT _has THEN
    RETURN false;
  END IF;

  -- A suspended or deleted account keeps no role.
  IF EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE user_id = _user_id
      AND account_status <> 'active'
  ) THEN
    RETURN false;
  END IF;

  IF _role = 'admin'::public.app_role THEN
    BEGIN
      _aal := (auth.jwt() ->> 'aal');
    EXCEPTION WHEN OTHERS THEN
      _aal := NULL;
    END;
    IF _aal IS DISTINCT FROM 'aal2' THEN
      RETURN false;
    END IF;
  END IF;

  RETURN true;
END;
$function$;
revoke all on function private.has_role(uuid, public.app_role) from public;
grant execute on function private.has_role(uuid, public.app_role) to authenticated, service_role;
create function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable set search_path to 'public', 'private' as $function$
  SELECT private.has_role(_user_id, _role);
$function$;
revoke all on function public.has_role(uuid, public.app_role) from public;
grant execute on function public.has_role(uuid, public.app_role) to anon, authenticated, service_role;

create function public.update_updated_at_column() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- The two-step rules every admin table carries (admin_writes_require_mfa_*).
create function public.stub_mfa_rules(p_table text, p_read_rule text) returns void language plpgsql as $$
declare v_aal constant text := $q$((select auth.jwt()) ->> 'aal') = 'aal2'$q$;
begin
  execute format('create policy %I on public.%I as restrictive for select to authenticated using (%s)', p_read_rule, p_table, v_aal);
  execute format('create policy admin_writes_require_mfa_ins on public.%I as restrictive for insert to authenticated with check (%s)', p_table, v_aal);
  execute format('create policy admin_writes_require_mfa_upd on public.%I as restrictive for update to authenticated using (%s)', p_table, v_aal);
  execute format('create policy admin_writes_require_mfa_del on public.%I as restrictive for delete to authenticated using (%s)', p_table, v_aal);
end $$;

-- The change log and the function log.
create table public.admin_activity_log (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references auth.users (id) on delete set null,
  action text not null,
  resource_type text not null,
  resource_id text,
  resource_name text,
  old_value jsonb,
  new_value jsonb,
  ip_address text,
  user_agent text,
  session_id text,
  success boolean default true,
  error_message text,
  created_at timestamptz not null default now()
);
create table public.edge_function_logs (
  id uuid primary key default gen_random_uuid(),
  function_name text not null,
  invocation_id text,
  status text not null,
  http_status integer,
  duration_ms integer,
  memory_mb integer,
  error_message text,
  error_stack text,
  request_size_bytes bigint,
  response_size_bytes bigint,
  triggered_by text,
  created_at timestamptz not null default now()
);
alter table public.admin_activity_log enable row level security;
alter table public.edge_function_logs enable row level security;
create policy admin_admin_log on public.admin_activity_log for all to authenticated
  using (has_role((select auth.uid()), 'admin'::app_role));
create policy admin_edge_fn on public.edge_function_logs for all to authenticated
  using (has_role((select auth.uid()), 'admin'::app_role));
select public.stub_mfa_rules('admin_activity_log', 'admin_activity_read_requires_mfa');
select public.stub_mfa_rules('edge_function_logs', 'edge_function_logs_read_requires_mfa');
grant all on public.admin_activity_log, public.edge_function_logs to authenticated, service_role;
grant references, trigger on public.admin_activity_log, public.edge_function_logs to anon;

-- Security scan snapshots: the scan function writes them, an admin marks one as reviewed.
create table public.security_scan_snapshots (
  id uuid primary key default gen_random_uuid(),
  scanned_at timestamptz not null default now(),
  total_findings integer not null default 0,
  error_count integer not null default 0,
  warn_count integer not null default 0,
  findings jsonb not null default '[]',
  added_findings jsonb not null default '[]',
  removed_findings jsonb not null default '[]',
  modified_findings jsonb not null default '[]',
  has_diff boolean not null default false,
  acknowledged_at timestamptz,
  acknowledged_by uuid,
  created_at timestamptz not null default now()
);
alter table public.security_scan_snapshots enable row level security;
create policy "Admins can acknowledge scan snapshots" on public.security_scan_snapshots for update to authenticated
  using (has_role((select auth.uid()), 'admin'::app_role)) with check (has_role((select auth.uid()), 'admin'::app_role));
create policy "Admins can view scan snapshots" on public.security_scan_snapshots for select to authenticated
  using (has_role((select auth.uid()), 'admin'::app_role));
create policy "Block public deletes" on public.security_scan_snapshots for delete to anon, authenticated using (false);
create policy "Block public inserts" on public.security_scan_snapshots for insert to anon, authenticated with check (false);
select public.stub_mfa_rules('security_scan_snapshots', 'security_scan_snapshots_read_requires_mfa');
grant all on public.security_scan_snapshots to authenticated, service_role;
grant references, trigger on public.security_scan_snapshots to anon;

-- The retention job, as live: it deletes old log rows as the database owner.
create table public.audit_retention_policy (
  source text primary key, retention_days integer not null, time_column text not null default 'created_at'
);
insert into public.audit_retention_policy values
  ('admin_activity_log', 400, 'created_at'), ('edge_function_logs', 90, 'created_at');
create function public.apply_audit_retention() returns table (source text, rows_deleted integer)
language plpgsql security definer set search_path to 'public' as $function$
DECLARE
  pol record;
  n integer;
BEGIN
  FOR pol IN SELECT * FROM public.audit_retention_policy LOOP
    EXECUTE format(
      'DELETE FROM public.%I WHERE %I < now() - ($1 || '' days'')::interval',
      pol.source, pol.time_column
    ) USING pol.retention_days::text;
    GET DIAGNOSTICS n = ROW_COUNT;
    source := pol.source; rows_deleted := n; RETURN NEXT;
  END LOOP;
END;
$function$;

-- Alert recipients, and the six alert types that are sent.
create function private.routed_alert_types() returns text[] language sql immutable set search_path to '' as $function$
  select array[
    'cron_failure',
    'rls_failure',
    'backup_restore_failure',
    'system_down',
    'system_recovered',
    'soc_incident_opened'
  ]
$function$;
revoke all on function private.routed_alert_types() from public;
create table public.security_alert_recipients (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  label text,
  alert_types text[] not null default array['cron_failure', 'rls_failure', 'backup_restore_failure'],
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger security_alert_recipients_set_updated_at before update on public.security_alert_recipients
  for each row execute function public.update_updated_at_column();
alter table public.security_alert_recipients enable row level security;
create policy "Admins manage alert recipients" on public.security_alert_recipients for all to authenticated
  using (has_role((select auth.uid()), 'admin'::app_role)) with check (has_role((select auth.uid()), 'admin'::app_role));
select public.stub_mfa_rules('security_alert_recipients', 'security_alert_recipients_read_requires_mfa');
grant all on public.security_alert_recipients to authenticated, service_role;
grant references, trigger on public.security_alert_recipients to anon;
-- The one recipient production holds, under a stand-in address.
insert into public.security_alert_recipients (email, label, alert_types)
  values ('owner@example.test', 'Owner', private.routed_alert_types());
-- Not on production: a recipient that holds a type which is no longer sent,
-- and an address in mixed case, so the allow list migration's clean-up runs.
insert into public.security_alert_recipients (email, label, alert_types)
  values ('Retired@Example.test', 'Old types', array['system_down', 'price_drop', 'cron_failure']);

-- The data access log, and the function that records a read of health data
-- (not SECURITY DEFINER on live, so every call failed).
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  action text not null,
  table_name text not null,
  record_id uuid,
  old_data jsonb,
  new_data jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now(),
  reason_code text,
  purpose text,
  data_classification text,
  siem_exported_at timestamptz
);
alter table public.audit_logs enable row level security;
create policy "Audit logs cannot be deleted" on public.audit_logs for delete using (false);
create policy "Audit logs cannot be inserted directly" on public.audit_logs for insert with check (false);
create policy "Audit logs cannot be updated" on public.audit_logs for update using (false) with check (false);
create policy "Audit logs: admins or own" on public.audit_logs for select to authenticated
  using (has_role((select auth.uid()), 'admin'::app_role) or (select auth.uid()) = user_id);
grant all on public.audit_logs to authenticated, service_role;
create function public.set_audit_log_user_id() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
BEGIN
  NEW.user_id := auth.uid();
  RETURN NEW;
END;
$function$;
create trigger audit_logs_set_user_id before insert on public.audit_logs
  for each row execute function public.set_audit_log_user_id();
create function public.log_data_access_with_reason(_table_name text, _record_id uuid, _reason_code text,
  _purpose text default null::text, _classification text default 'C2'::text)
returns uuid language plpgsql set search_path to 'public' as $function$
DECLARE
  _id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  IF _reason_code IS NULL OR length(btrim(_reason_code)) < 3 THEN
    RAISE EXCEPTION 'reason_code is required (>= 3 chars)';
  END IF;
  IF _classification NOT IN ('C0','C1','C2','C3','C4') THEN
    RAISE EXCEPTION 'invalid data_classification';
  END IF;
  INSERT INTO public.audit_logs (
    user_id, action, table_name, record_id,
    reason_code, purpose, data_classification
  ) VALUES (
    auth.uid(), 'READ', _table_name, _record_id,
    _reason_code, _purpose, _classification
  ) RETURNING id INTO _id;
  RETURN _id;
END;
$function$;
grant execute on function public.log_data_access_with_reason(text, uuid, text, text, text) to public, authenticated, service_role;

-- Backup codes, and the function that made them (unsalted SHA-256 on live).
create extension if not exists pgcrypto schema extensions;
create table public.mfa_backup_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, code_hash)
);
alter table public.mfa_backup_codes enable row level security;
create policy "Users can view their own backup codes" on public.mfa_backup_codes for select to authenticated
  using ((select auth.uid()) = user_id);
grant select on public.mfa_backup_codes to authenticated;
grant all on public.mfa_backup_codes to service_role;
create function private.regenerate_mfa_backup_codes() returns text[]
language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  v_uid      uuid := auth.uid();
  v_aal      text := coalesce(auth.jwt() ->> 'aal', '');
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_codes    text[] := '{}';
  v_raw      text;
  i int;
  j int;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  if v_aal <> 'aal2' then
    raise exception 'Two-step verification must be completed before backup codes can be issued'
      using errcode = '42501';
  end if;

  delete from public.mfa_backup_codes where user_id = v_uid;

  for i in 1..10 loop
    v_raw := '';
    for j in 1..10 loop
      v_raw := v_raw || substr(v_alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % 32), 1);
    end loop;

    insert into public.mfa_backup_codes (user_id, code_hash)
    values (v_uid, encode(digest(v_raw, 'sha256'), 'hex'));

    v_codes := array_append(v_codes, substr(v_raw, 1, 5) || '-' || substr(v_raw, 6, 5));
  end loop;

  return v_codes;
end;
$function$;
revoke all on function private.regenerate_mfa_backup_codes() from public;
grant execute on function private.regenerate_mfa_backup_codes() to authenticated, service_role;
create function public.regenerate_mfa_backup_codes() returns text[]
language sql set search_path to 'public', 'private' as $function$
  SELECT private.regenerate_mfa_backup_codes();
$function$;
revoke all on function public.regenerate_mfa_backup_codes() from public;
grant execute on function public.regenerate_mfa_backup_codes() to authenticated, service_role;

-- Alerts the price syncs and checks raise. An admin acknowledged one by
-- updating the table.
create table public.scraper_alerts (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null,
  alert_type text not null check (alert_type = any (array['below_floor', 'sudden_drop', 'scrape_failed', 'no_data',
    'broken_url', 'denied_call_burst', 'completeness_audit_failure'])),
  severity text not null default 'warning' check (severity = any (array['info', 'warning', 'critical'])),
  message text not null,
  current_count integer,
  previous_count integer,
  expected_min integer,
  acknowledged boolean not null default false,
  acknowledged_by uuid,
  acknowledged_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.scraper_alerts enable row level security;
create policy "Admins can acknowledge alerts" on public.scraper_alerts for update to authenticated
  using (has_role((select auth.uid()), 'admin'::app_role)) with check (has_role((select auth.uid()), 'admin'::app_role));
create policy "Admins can view scraper alerts" on public.scraper_alerts for select to authenticated
  using (has_role((select auth.uid()), 'admin'::app_role));
create policy "Block client-side inserts on scraper alerts" on public.scraper_alerts for insert to authenticated with check (false);
create policy "Block deletes on scraper alerts" on public.scraper_alerts for delete to authenticated using (false);
select public.stub_mfa_rules('scraper_alerts', 'scraper_alerts_read_requires_mfa');
grant all on public.scraper_alerts to authenticated, service_role;
grant references, trigger on public.scraper_alerts to anon;

-- Vault and pg_net, as run-preview-replay.sh stands them in: a secret is kept
-- in the clear and a request is queued, never sent.
create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, description text not null default '',
  secret text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create view vault.decrypted_secrets as select *, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(new_secret text, new_name text default null, new_description text default '', new_key_id uuid default null)
returns uuid language sql as $$
  insert into vault.secrets (secret, name, description) values (new_secret, new_name, coalesce(new_description, '')) returning id $$;
create schema net;
create table net.http_request_queue (id bigserial primary key, method text not null, url text not null, headers jsonb, body bytea,
  timeout_milliseconds int not null);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
  headers jsonb default '{"Content-Type":"application/json"}', timeout_milliseconds int default 5000)
returns bigint language sql volatile as $$
  insert into net.http_request_queue (method, url, headers, body, timeout_milliseconds)
  values ('POST', url, headers, convert_to(body::text, 'UTF8'), timeout_milliseconds) returning id $$;

-- The helper scheduled jobs call a function through, with the service key.
create function public.call_edge_with_service_role(p_url text, p_body jsonb default '{}'::jsonb)
returns bigint language plpgsql security definer set search_path to 'public', 'vault' as $function$
declare
  v_key text;
  v_request_id bigint;
begin
  select decrypted_secret
    into v_key
  from vault.decrypted_secrets
  where name = 'service_role_key'
  limit 1;

  if v_key is null or length(v_key) = 0 then
    raise exception 'Missing Vault secret: service_role_key';
  end if;

  select net.http_post(
    url := p_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', v_key,
      'Authorization', 'Bearer ' || v_key
    ),
    body := coalesce(p_body, '{}'::jsonb),
    timeout_milliseconds := 120000
  )
  into v_request_id;

  return v_request_id;
end;
$function$;
revoke all on function public.call_edge_with_service_role(text, jsonb) from public;
grant execute on function public.call_edge_with_service_role(text, jsonb) to service_role;

-- The helper the clean-up jobs run their SQL through.
create table public.cron_run_log (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms integer,
  status text not null,
  rows_affected integer,
  error_message text
);
alter table public.cron_run_log enable row level security;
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
       set finished_at   = clock_timestamp(),
           duration_ms   = (extract(epoch from clock_timestamp() - _start) * 1000)::integer,
           status        = 'success',
           rows_affected = _rows
     where id = _log_id;
  exception when others then
    update public.cron_run_log
       set finished_at   = clock_timestamp(),
           duration_ms   = (extract(epoch from clock_timestamp() - _start) * 1000)::integer,
           status        = 'error',
           error_message = sqlerrm
     where id = _log_id;
  end;

  return _log_id;
end;
$function$;
revoke all on function public.run_logged_cleanup(text, text) from public;
grant execute on function public.run_logged_cleanup(text, text) to service_role;

-- Three tables a visitor reads, whose policies asked for the admin role.
-- (The real tables point at the biomarker tables. These hold the ids only.)
create table public.curated_test_profiles (
  id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null,
  is_published boolean not null default false
);
create table public.curated_test_profile_biomarkers (
  id uuid primary key default gen_random_uuid(),
  curated_test_profile_id uuid not null references public.curated_test_profiles (id) on delete cascade,
  biomarker_id uuid not null
);
create table public.reference_range_contexts (
  id uuid primary key default gen_random_uuid(), biomarker_id uuid,
  governance_status text not null default 'draft', is_active boolean not null default false
);
alter table public.curated_test_profiles enable row level security;
alter table public.curated_test_profile_biomarkers enable row level security;
alter table public.reference_range_contexts enable row level security;
create policy "curated_test_profiles public read published" on public.curated_test_profiles for select to anon, authenticated
  using (is_published or (select has_role((select auth.uid()), 'admin'::app_role)));
create policy "curated_test_profile_biomarkers public read" on public.curated_test_profile_biomarkers for select to anon, authenticated
  using (exists (select 1 from curated_test_profiles p
      where p.id = curated_test_profile_biomarkers.curated_test_profile_id and p.is_published)
    or (select has_role((select auth.uid()), 'admin'::app_role)));
create policy "reference_range_contexts public read active" on public.reference_range_contexts for select to anon, authenticated
  using ((is_active and governance_status = 'approved') or (select has_role((select auth.uid()), 'admin'::app_role)));
grant select on public.curated_test_profiles, public.curated_test_profile_biomarkers, public.reference_range_contexts
  to anon, authenticated;
grant all on public.curated_test_profiles, public.curated_test_profile_biomarkers, public.reference_range_contexts to service_role;

-- Left-over grants. Functions that PUBLIC, so a visitor, could execute, with
-- the ACLs production held, and the triggers that use them.
create table public.category_aliases (category_id uuid not null, alias text not null, match_type text not null);
create table public.category_test_mapping (provider_test_id uuid not null, category_id uuid not null);
create table public.stub_provider_tests (id uuid primary key default gen_random_uuid(), test_name text not null);
create function public.resolve_categories_for_text(_text text) returns uuid[]
language plpgsql stable set search_path to 'public' as $function$
DECLARE
  result uuid[] := '{}'::uuid[];
  lower_text text;
BEGIN
  IF _text IS NULL OR _text = '' THEN RETURN result; END IF;
  lower_text := lower(_text);

  SELECT COALESCE(array_agg(DISTINCT category_id), '{}'::uuid[]) INTO result
  FROM public.category_aliases
  WHERE (match_type = 'exact'    AND lower(alias) = lower_text)
     OR (match_type = 'contains' AND lower_text LIKE '%' || lower(alias) || '%')
     OR (match_type = 'regex'    AND lower_text ~ alias);

  RETURN result;
END;
$function$;
grant execute on function public.resolve_categories_for_text(text) to public, service_role;
-- The two triggers that call it: SECURITY DEFINER, owned by the database owner.
create function public.provider_tests_autoclassify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.category_test_mapping (provider_test_id, category_id)
  select new.id, unnest(public.resolve_categories_for_text(new.test_name));
  return new;
end $$;
create function public.provider_tests_autoclassify_upd() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  delete from public.category_test_mapping where provider_test_id = new.id;
  insert into public.category_test_mapping (provider_test_id, category_id)
  select new.id, unnest(public.resolve_categories_for_text(new.test_name));
  return new;
end $$;
revoke all on function public.provider_tests_autoclassify(), public.provider_tests_autoclassify_upd() from public;
create trigger stub_provider_tests_autoclassify after insert on public.stub_provider_tests
  for each row execute function public.provider_tests_autoclassify();
create trigger stub_provider_tests_autoclassify_upd after update of test_name on public.stub_provider_tests
  for each row execute function public.provider_tests_autoclassify_upd();
grant all on public.stub_provider_tests, public.category_test_mapping, public.category_aliases to service_role;

create function public.mcp_run_status_class(p_status text) returns text language sql immutable as $$
  select case when p_status in ('success', 'completed') then 'ok' else 'other' end $$;
create function public.provider_test_product_path(u text) returns text language sql immutable as $$
  select regexp_replace(coalesce(u, ''), '^https?://[^/]+', '') $$;
grant execute on function public.mcp_run_status_class(text), public.provider_test_product_path(text)
  to public, authenticated, service_role;
-- One of the four trigger functions PUBLIC could execute, on a table an admin writes.
create table public.os_plugin_settings (plugin text primary key, enabled boolean not null default false,
  updated_at timestamptz not null default '2026-01-01');
create function public.os_plugin_settings_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
grant execute on function public.os_plugin_settings_touch() to public, authenticated, service_role;
create trigger os_plugin_settings_touch before update on public.os_plugin_settings
  for each row execute function public.os_plugin_settings_touch();
insert into public.os_plugin_settings (plugin) values ('ga4');
grant select, update on public.os_plugin_settings to authenticated;
create function public.categories_set_path() returns trigger language plpgsql as $$ begin return new; end $$;
create function public.validate_live_comparison_panel_rows() returns trigger language plpgsql as $$ begin return new; end $$;
create function private.tests_master_normalise_sample_type() returns trigger language plpgsql as $$ begin return new; end $$;
grant execute on function public.categories_set_path(), public.validate_live_comparison_panel_rows() to public;

-- Table rights no session can use. audit_retention_policy lost its write
-- rights on 6 December and kept TRUNCATE.
alter table public.audit_retention_policy enable row level security;
grant select, references, trigger, truncate on public.audit_retention_policy to authenticated;
grant references, trigger on public.audit_retention_policy to anon;
-- A locked biomarker table: the migration must leave its grants alone.
create table public.biomarker_hub (id uuid primary key default gen_random_uuid(), status text not null default 'active');
alter table public.biomarker_hub enable row level security;
grant select, references, trigger, truncate on public.biomarker_hub to authenticated;
grant select, references, trigger on public.biomarker_hub to anon;

-- The picture check and its summary, with the rights live had on 31/12/2026.
create table public.provider_image_audit (id uuid primary key default gen_random_uuid(), run_id uuid not null,
  provider_id text, status text, checked_at timestamptz not null default now());
alter table public.provider_image_audit enable row level security;
create policy "Admins can view image audit" on public.provider_image_audit for select to authenticated
  using (public.has_role((select auth.uid()), 'admin'::public.app_role));
create view public.provider_image_audit_latest with (security_invoker = true) as
  select a.provider_id, count(*) as total, count(*) filter (where a.status = 'ok') as ok
  from public.provider_image_audit a
  where a.run_id = (select l.run_id from public.provider_image_audit l order by l.checked_at desc limit 1)
  group by a.provider_id;
grant select on public.provider_image_audit to authenticated;
grant select on public.provider_image_audit_latest to anon, authenticated;
-- A view a visitor may read, so the general rule has one that answers.
create view public.biomarkers_canonical with (security_invoker = on) as select id from public.biomarker_hub;
grant select on public.biomarkers_canonical to anon, authenticated;

-- What a table or function of production starts with (pg_default_acl, 01/01/2027).
-- Last, because the tables above hold the rights production gave them since.
-- Without it, a migration that forgets to close a new one passes here.
alter default privileges in schema public grant select, references, trigger, truncate on tables to anon;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
