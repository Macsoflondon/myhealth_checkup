-- Stand-ins for run-cc-security.sh only. Never load into a real project.
--
-- Each table and function below is what production held on 31/12/2026, before
-- the migrations 20270102132547 to 20270102132551 (read with
-- information_schema.columns, pg_trigger and pg_get_functiondef). The bodies
-- of call_edge_with_automations(), sanitize_protected_call_log() and
-- detect_protected_call_abuse() are the live ones, byte for byte (the same
-- md5 as pg_proc.prosrc). rate_limit_hit() is the live one less one comment.
-- The migrations under test then run on top, so a check that passes here
-- passes for the same reason it will on production.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
do $$ begin create role supabase_admin nologin; exception when duplicate_object then null; end $$;
grant usage on schema public to anon, authenticated, service_role;
-- What a table or function of production starts with (pg_default_acl, 01/01/2027).
-- Without it, a migration that forgets to close a new one passes here.
alter default privileges in schema public grant select, references, trigger, truncate on tables to anon;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid $$;

-- has_role as migration 20270102132510 leaves it: the caller's own account,
-- an admin only with two-step sign-in.
create type public.app_role as enum ('admin', 'moderator', 'user');
create table public.user_roles (user_id uuid not null, role public.app_role not null, unique (user_id, role));
alter table public.user_roles enable row level security;
create function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language plpgsql stable security definer set search_path to '' as $function$
begin
  if _user_id is null or _user_id is distinct from auth.uid() then return false; end if;
  if not exists (select 1 from public.user_roles r where r.user_id = _user_id and r.role = _role) then
    return false;
  end if;
  return _role <> 'admin'::public.app_role or (auth.jwt() ->> 'aal') = 'aal2';
end $function$;
revoke all on function public.has_role(uuid, public.app_role) from public;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

-- Vault and pg_net, as run-preview-replay.sh stands them in: a secret is kept
-- in the clear and a request is queued, never sent.
create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text not null);
create view vault.decrypted_secrets as select *, secret as decrypted_secret from vault.secrets;
create schema net;
create table net.http_request_queue (id bigserial primary key, method text not null, url text not null, headers jsonb, body bytea,
  timeout_milliseconds int not null);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
  headers jsonb default '{"Content-Type":"application/json"}', timeout_milliseconds int default 5000)
returns bigint language sql volatile as $$
  insert into net.http_request_queue (method, url, headers, body, timeout_milliseconds)
  values ('POST', url, headers, convert_to(body::text, 'UTF8'), timeout_milliseconds) returning id $$;

-- The helper one scheduled job calls a function through, with the automations key.
create function public.call_edge_with_automations(p_url text, p_body jsonb default '{}'::jsonb)
 returns bigint
 language plpgsql
 set search_path to 'public', 'vault'
as $function$
declare
  v_key text;
  v_request_id bigint;
begin
  if p_url is null or p_url !~ '^https://[a-z0-9-]+\.(supabase\.co|functions\.supabase\.co)/' then
    raise exception 'Refusing to send automation credentials to untrusted URL';
  end if;

  select decrypted_secret
    into v_key
  from vault.decrypted_secrets
  where name = 'automations_apikey'
  limit 1;

  if v_key is null or length(v_key) = 0 then
    raise exception 'Missing Vault secret: automations_apikey';
  end if;

  select net.http_post(
    url := p_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', v_key,
      'Authorization', 'Bearer ' || v_key,
      'x-api-key', v_key,
      'x-automation-key', v_key,
      'x-cron-key', v_key,
      'x-cron-secret', v_key
    ),
    body := coalesce(p_body, '{}'::jsonb)
  )
  into v_request_id;

  return v_request_id;
end;
$function$;
revoke all on function public.call_edge_with_automations(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.call_edge_with_automations(text, jsonb) to service_role, supabase_admin;

-- Every scheduled job that names the helper (cron.job, 31/12/2026).
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text not null, command text not null,
  active boolean not null default true);
insert into cron.job (jobname, schedule, command) values ('aggregate-provider-blogs', '0 4 * * *',
  $job$select public.call_edge_with_automations('https://clvuioagsgfadynuvodj.supabase.co/functions/v1/blog-aggregate', '{"source":"pg_cron"}'::jsonb);$job$);

-- The six logs soc-cluster reads, with the columns it reads.
create table public.protected_call_log (
  id uuid primary key default gen_random_uuid(),
  caller_id uuid,
  function_name text not null,
  status text not null,
  ip_address text,
  user_agent text,
  details jsonb,
  created_at timestamptz not null default now()
);
create table public.scraper_alerts (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null,
  alert_type text not null,
  severity text not null default 'warning',
  message text not null,
  current_count integer,
  expected_min integer,
  acknowledged boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.operational_alerts (
  id uuid primary key default gen_random_uuid(),
  alert_type text not null default 'x',
  source text not null,
  entity_type text,
  entity_name text,
  is_resolved boolean default false,
  last_seen_at timestamptz not null default now()
);
create table public.edge_function_logs (
  id uuid primary key default gen_random_uuid(),
  function_name text not null,
  status text not null,
  http_status integer,
  created_at timestamptz not null default now()
);
create table public.cron_run_log (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  status text not null,
  started_at timestamptz not null default now()
);
create table public.csp_reports (
  id uuid primary key default gen_random_uuid(),
  received_at timestamptz not null default now(),
  ip_address text,
  user_agent text,
  report jsonb not null default '{}',
  document_uri text,
  violated_directive text,
  blocked_uri text
);
do $$
declare t text;
begin
  foreach t in array array['protected_call_log', 'scraper_alerts', 'operational_alerts', 'edge_function_logs',
    'cron_run_log', 'csp_reports'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- The two triggers on the refused call log.
create function public.sanitize_protected_call_log()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
DECLARE
  txt text;
BEGIN
  -- Redact details jsonb by serialising, scrubbing, and reparsing
  IF NEW.details IS NOT NULL THEN
    txt := NEW.details::text;
    txt := regexp_replace(txt, '(?i)(bearer\s+)[A-Za-z0-9._\-]+', '\1[REDACTED]', 'g');
    txt := regexp_replace(txt, '(?i)("?(api[_-]?key|authorization|token|password|secret|cookie|set-cookie|x-api-key)"?\s*[:=]\s*")[^"\\]+(")', '\1[REDACTED]\3', 'g');
    txt := regexp_replace(txt, '(?i)(eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,})', '[REDACTED_JWT]', 'g');
    txt := regexp_replace(txt, 'sk-[A-Za-z0-9]{20,}', '[REDACTED_KEY]', 'g');
    -- Cap serialised size at 8KB
    IF length(txt) > 8192 THEN
      txt := substring(txt FROM 1 FOR 8192);
      -- Fallback to a safe jsonb when truncation broke JSON
      BEGIN
        NEW.details := txt::jsonb;
      EXCEPTION WHEN others THEN
        NEW.details := jsonb_build_object('truncated', true, 'preview', substring(txt FROM 1 FOR 1024));
      END;
    ELSE
      BEGIN
        NEW.details := txt::jsonb;
      EXCEPTION WHEN others THEN
        NEW.details := jsonb_build_object('sanitized', true, 'preview', substring(txt FROM 1 FOR 1024));
      END;
    END IF;
  END IF;

  -- Redact user_agent (rarely sensitive but cap length + scrub bearer-style strings)
  IF NEW.user_agent IS NOT NULL THEN
    NEW.user_agent := regexp_replace(NEW.user_agent, '(?i)(bearer\s+)[A-Za-z0-9._\-]+', '\1[REDACTED]', 'g');
    IF length(NEW.user_agent) > 512 THEN
      NEW.user_agent := substring(NEW.user_agent FROM 1 FOR 512);
    END IF;
  END IF;

  -- Truncate IP if obviously oversized junk
  IF NEW.ip_address IS NOT NULL AND length(NEW.ip_address) > 64 THEN
    NEW.ip_address := substring(NEW.ip_address FROM 1 FOR 64);
  END IF;

  RETURN NEW;
END;
$function$;
create trigger trg_sanitize_protected_call_log before insert or update on public.protected_call_log
  for each row execute function public.sanitize_protected_call_log();
create function public.detect_protected_call_abuse()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
DECLARE
  denied_count integer;
  recent_alert boolean;
  alert_key    text;
BEGIN
  IF NEW.status IS DISTINCT FROM 'denied' THEN
    RETURN NEW;
  END IF;

  -- Count denied calls in the last 15 min from the same caller_id OR ip_address.
  SELECT COUNT(*) INTO denied_count
  FROM public.protected_call_log
  WHERE status = 'denied'
    AND created_at > now() - INTERVAL '15 minutes'
    AND (
      (NEW.caller_id IS NOT NULL AND caller_id = NEW.caller_id)
      OR (NEW.ip_address IS NOT NULL AND ip_address = NEW.ip_address)
    );

  IF denied_count < 5 THEN
    RETURN NEW;
  END IF;

  alert_key := COALESCE('user:' || NEW.caller_id::text, 'ip:' || NEW.ip_address, 'unknown');

  -- Suppress duplicate alerts: only one per caller/ip per hour.
  SELECT EXISTS (
    SELECT 1 FROM public.scraper_alerts
    WHERE alert_type = 'denied_call_burst'
      AND provider_id = alert_key
      AND created_at > now() - INTERVAL '1 hour'
  ) INTO recent_alert;

  IF recent_alert THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.scraper_alerts (
    provider_id, alert_type, severity, message, current_count, expected_min
  ) VALUES (
    alert_key,
    'denied_call_burst',
    CASE WHEN denied_count >= 20 THEN 'critical' ELSE 'warning' END,
    format('%s denied protected calls in 15 min from %s (function=%s)',
           denied_count, alert_key, NEW.function_name),
    denied_count,
    5
  );

  RETURN NEW;
END;
$function$;
create trigger trg_detect_protected_call_abuse after insert on public.protected_call_log
  for each row execute function public.detect_protected_call_abuse();

-- The shared counter.
create table public.api_rate_limits (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null,
  client_key text not null,
  request_count integer not null default 1,
  window_start timestamptz not null default now(),
  created_at timestamptz default now()
);
alter table public.api_rate_limits enable row level security;
create index idx_rate_limits_lookup on public.api_rate_limits (endpoint, client_key, window_start);
create function public.rate_limit_hit(
  p_endpoint text,
  p_client_key text,
  p_limit integer,
  p_window_seconds integer default 60
)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_bucket timestamptz;
  v_count integer;
begin
  if p_endpoint is null or length(p_endpoint) not between 1 and 100
     or p_client_key is null or length(p_client_key) not between 1 and 200
     or p_limit is null or p_limit < 1
     or p_window_seconds is null or p_window_seconds not between 1 and 3600 then
    raise exception 'Invalid rate limit arguments' using errcode = '22023';
  end if;

  v_bucket := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds
  );

  perform pg_advisory_xact_lock(hashtextextended(p_endpoint || '|' || p_client_key, 0));

  update public.api_rate_limits
     set request_count = request_count + 1
   where endpoint = p_endpoint
     and client_key = p_client_key
     and window_start = v_bucket
  returning request_count into v_count;

  if v_count is null then
    insert into public.api_rate_limits (endpoint, client_key, window_start, request_count)
    values (p_endpoint, p_client_key, v_bucket, 1);
    v_count := 1;
  end if;

  return v_count <= p_limit;
end;
$function$;
revoke all on function public.rate_limit_hit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, text, integer, integer) to service_role;

-- Incidents, with the columns the heat map counts and an admin changes.
create table public.soc_incidents (
  id uuid primary key default gen_random_uuid(),
  cluster_key text not null,
  source text not null,
  entity text,
  severity text not null,
  status text not null default 'open',
  title text not null default 't',
  assignee_id uuid, acknowledged_at timestamptz, acknowledged_by uuid,
  resolved_at timestamptz, resolved_by uuid, resolution_note text
);
create unique index soc_incidents_active_cluster_uq on public.soc_incidents (cluster_key)
  where status in ('open', 'acknowledged');
create table public.soc_incident_events (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.soc_incidents (id) on delete cascade,
  actor_id uuid,
  event_type text not null check (event_type in ('created', 'signal_added', 'acknowledged', 'assigned', 'unassigned',
    'resolved', 'reopened', 'suppressed', 'note', 'severity_changed')),
  detail jsonb not null default '{}',
  created_at timestamptz not null default clock_timestamp()
);
alter table public.soc_incident_events enable row level security;
alter table public.soc_incidents enable row level security;
grant select on public.soc_incidents to authenticated;
grant all on public.soc_incidents to service_role;
