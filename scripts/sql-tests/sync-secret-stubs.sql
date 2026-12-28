-- Extra stand-ins for run-sync-secret.sh, loaded after price-sync-stubs.sql.
-- Never load into a real project.
delete from vault.decrypted_secrets;
alter table vault.decrypted_secrets add column created_at timestamptz not null default now();
drop function public.mhc_sync_secret();
-- pg_net's queue refuses a null url (net.http_request_queue.url is not null).
alter table net.requests alter column url set not null;
-- The migration that creates mhc_sync_secret() also touches these two tables.
create table public.funnel_events (
  session_id text, anonymous_id text, user_id uuid, funnel_stage text, revenue_amount numeric,
  entity_name text, entity_id text, provider_id text
);
create table public.revenue_events (session_id text, order_reference text);
