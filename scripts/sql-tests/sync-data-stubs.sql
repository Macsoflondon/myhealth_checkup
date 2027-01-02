-- What the sync-data migrations (20270102120537 onwards) touch, for a throwaway
-- database: provider_tests with the columns they read, the three tables a noisy
-- correction would write, and the two row triggers that make a plain update of
-- a test noisy on production. Used by run-sync-data.sh only.

do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
-- What a table or function of production starts with (pg_default_acl, 01/01/2027).
-- Without it, a migration that forgets to close a new one passes here.
alter default privileges in schema public grant select, references, trigger, truncate on tables to anon;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('test.uid', true), '')::uuid
$$;
grant usage on schema auth to public;

create table public.provider_tests (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null,
  test_name text not null,
  url text,
  biomarkers_list jsonb,
  biomarker_count integer,
  is_active boolean default true,
  price numeric(10, 2),
  -- As migration 20260805172440 created it.
  gp_review_included boolean default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  scraped_at timestamptz,
  last_validated_at timestamptz
);

-- As production has it: the test's id is held as text.
create table public.product_change_log (
  id uuid primary key default gen_random_uuid(),
  provider_test_id text not null,
  provider_id text not null,
  change_type text not null,
  old_value jsonb,
  new_value jsonb,
  changed_by text default 'scraper',
  scrape_run_id text,
  created_at timestamptz not null default now()
);
create table public.provider_test_history (
  id uuid primary key default gen_random_uuid(),
  provider_test_id uuid,
  provider_id text not null,
  test_name text not null,
  price numeric,
  snapshot_at timestamptz not null default now()
);
create table public.provider_price_changes (
  id bigserial primary key,
  provider_test_id uuid,
  provider_id text,
  old_price numeric,
  new_price numeric,
  changed_at timestamptz not null default now()
);

-- update_provider_tests_updated_at: every update moves the sitemap's date.
create function public.update_updated_at_column() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger update_provider_tests_updated_at before update on public.provider_tests
  for each row execute function public.update_updated_at_column();

-- Stands in for the triggers that write a log row for a changed test.
create function public.log_any_change() returns trigger language plpgsql as $$
begin
  insert into public.product_change_log (provider_test_id, provider_id, change_type)
  values (new.id::text, new.provider_id, 'category_changed');
  return new;
end $$;
create trigger provider_tests_log_category_change after update on public.provider_tests
  for each row execute function public.log_any_change();
