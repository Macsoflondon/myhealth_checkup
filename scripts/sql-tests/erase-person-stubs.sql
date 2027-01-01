-- The tables admin_erase_person() reaches, on top of supabase-stubs.sql. Only
-- the columns it reads, with production's types and delete rules (01/01/2027).
-- Used by run-erase-person.sh only.
alter table auth.users add column email text, add column raw_user_meta_data jsonb;
create table auth.audit_log_entries (id uuid primary key default gen_random_uuid(), payload json, ip_address varchar not null default '');
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade);
create schema storage;
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner_id text);

alter table public.audit_logs add column old_data jsonb;
create table public.admin_activity_log (
  id uuid primary key default gen_random_uuid(), admin_user_id uuid,
  action text not null, resource_type text not null, resource_id text,
  resource_name text, old_value jsonb, new_value jsonb, ip_address text,
  user_agent text, session_id text, success boolean default true,
  error_message text, created_at timestamptz not null default now()
);

create table public.consumer_complaints (id serial primary key, reference text not null, name text not null, email text not null);
create table public.newsletter_subscribers (id serial primary key, email text not null unique, status text not null, consent_ip inet, consent_user_agent text);
create table public.landing_signups (id serial primary key, first_name text not null, email text not null, consent_ip inet, consent_user_agent text);
create table public.security_alert_recipients (id serial primary key, email text not null);
create table public.data_sharing_grants (id serial primary key, user_id uuid not null references auth.users (id) on delete cascade, recipient_email text not null);
create table public.funnel_events (id serial primary key, session_id text not null, user_id uuid references auth.users (id) on delete set null, anonymous_id text);
create table public.user_events (like public.funnel_events including all);
create table public.user_sessions (like public.funnel_events including all);
alter table public.user_events add foreign key (user_id) references auth.users (id) on delete set null;
alter table public.user_sessions add foreign key (user_id) references auth.users (id) on delete set null;
create table public.revenue_events (id serial primary key, session_id text, user_id uuid references auth.users (id) on delete set null, anonymous_id text, amount numeric not null);
create table public.ai_operation_logs (id serial primary key, user_id uuid references auth.users (id) on delete set null, session_id text);
create table public.recommendation_history (id serial primary key, user_id text not null);
create table public.orders (id serial primary key, user_id uuid not null);
create table public.fhir_export_jobs (id serial primary key, user_id uuid not null);
create table public.organisation_members (id serial primary key, user_id uuid not null);
create table public.notification_events (id serial primary key, user_id uuid not null);
create table public.notification_channel_preferences (id serial primary key, user_id uuid not null);
create table public.user_profiles (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade, first_name text);
-- created_by is the one key to an account without a delete rule on production.
-- It stands first here, so its check runs before the cascade of user_id.
create table public.health_insights (id serial primary key, created_by uuid references auth.users (id), user_id uuid not null references auth.users (id) on delete cascade, title text);

create table private.record_purge_queue (
  id bigint generated always as identity primary key, user_id uuid not null,
  storage_bucket text, storage_path text, reason text not null, completed_at timestamptz
);
-- The real one (20261129013336) queues every report and its file. This one
-- queues one file, so a test can see it was asked and is not queued twice.
create function private.record_queue_all(p_user uuid, p_reason text) returns integer
language plpgsql security definer set search_path to '' as $$
begin
  insert into private.record_purge_queue (user_id, storage_bucket, storage_path, reason)
  values (p_user, 'test-results', p_user::text || '/report.pdf', p_reason);
  return 1;
end $$;
