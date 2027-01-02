-- What the provider record migrations (20270102120500 to 20270102120502) touch
-- beyond collection-routes-stubs.sql, for a throwaway database. Run after
-- 20261229130000, on the real tests of src/lib/__tests__/fixtures/collection-routes.json.
-- Used by run-provider-record.sh only.

-- 1. The research record: nine providers, as provider_metadata names them.
alter table public.provider_metadata add column metadata jsonb default '{}'::jsonb;
insert into public.provider_metadata (slug, provider_name, metadata) values
  ('clinilabs', 'Clinilabs', '{"accreditation_research_source": "claude/clinilabs-accreditation-research-2026-08-13.md"}'),
  ('goodbody-clinic', 'Goodbody Clinic', '{}'),
  ('lola-health', 'Lola Health', '{}'),
  ('london-health-company', 'London Health Company', '{}'),
  ('london-medical-laboratory', 'London Medical Laboratory', '{}'),
  ('medical-diagnosis', 'Medical Diagnosis', '{}'),
  ('medichecks', 'Medichecks', '{}'),
  ('randox', 'Randox Health', '{}'),
  ('sports-blood-tests', 'EDGE', '{}')
on conflict (slug) do nothing;

-- 2. Sign-in, as supabase-stubs.sql has it (admin needs a two-step session).
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create type public.app_role as enum ('admin', 'moderator', 'user');
create table public.user_roles (user_id uuid not null, role public.app_role not null);
create function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.user_roles r where r.user_id = _user_id and r.role = _role)
    and (_role <> 'admin' or (auth.jwt() ->> 'aal') = 'aal2')
$$;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

-- 3. The tables a noisy correction would write.
create table public.provider_test_history (
  id uuid primary key default gen_random_uuid(),
  provider_test_id uuid references public.provider_tests (id) on delete set null,
  provider_id text not null,
  test_name text not null,
  price numeric,
  total_expected_cost numeric,
  scrape_source_url text,
  snapshot_at timestamptz not null default now()
);
create table public.product_change_log (
  id bigserial primary key,
  provider_test_id text,
  provider_id text,
  change_type text not null,
  changed_at timestamptz not null default now()
);
create table public.provider_price_changes (
  id bigserial primary key,
  provider_test_id uuid,
  provider_id text,
  test_name text,
  old_price numeric,
  new_price numeric,
  changed_at timestamptz not null default now()
);

-- provider_tests.in_stock as production has it (boolean, default true).
alter table public.provider_tests add column in_stock boolean default true;

-- 4. The stored columns as the syncs left them on 30/12/2026: a total that is
-- the price alone (empty for EDGE), every flag true (EDGE without CQC, one
-- Clinilabs test without any), and dates that must not move.
update public.provider_tests
set total_expected_cost = case when provider_id = 'sports-blood-tests' then null else price end,
    lab_ukas_accredited = true,
    lab_iso15189 = true,
    lab_cqc_regulated = case when provider_id = 'sports-blood-tests' then null else true end,
    updated_at = '2026-12-29 18:00:00+00',
    scraped_at = '2026-12-29 17:59:00+00',
    last_validated_at = '2026-12-29 17:58:00+00';
update public.provider_tests
set lab_ukas_accredited = null, lab_cqc_regulated = null, lab_iso15189 = null
where id = (select id from public.provider_tests where provider_id = 'clinilabs' order by id limit 1);
-- One Medichecks test sold out and one Randox test of unknown stock. Every
-- stored location_options names a place no test is sold at: the listing must
-- not read it.
update public.provider_tests set in_stock = false
where id = (select id from public.provider_tests where provider_id = 'medichecks' order by id limit 1);
update public.provider_tests set in_stock = null
where id = (select id from public.provider_tests where provider_id = 'randox' order by id limit 1);
update public.provider_tests set location_options = '["nowhere"]'::jsonb;

-- Three tests no longer listed: one without a price, one with a wrong stored
-- total, one of a provider the record does not know.
insert into public.provider_tests
  (id, provider_id, provider_test_id, test_name, price, sample_type, clinic_visit_available, home_kit_available,
   total_expected_cost, lab_ukas_accredited, lab_cqc_regulated, lab_iso15189, is_active, is_addon,
   updated_at, scraped_at, last_validated_at)
values
  ('00000000-0000-4000-9000-000000000001', 'medichecks', 'gone-1', 'Gone, no price', null, 'Blood', true, false,
   12, true, true, true, false, false, '2026-11-01 09:00:00+00', '2026-11-01 08:00:00+00', null),
  ('00000000-0000-4000-9000-000000000002', 'clinilabs', 'gone-2', 'Gone, wrong total', 100, 'Venous blood', true, false,
   100, true, true, true, false, false, '2026-11-02 09:00:00+00', '2026-11-02 08:00:00+00', '2026-11-02 07:00:00+00'),
  ('00000000-0000-4000-9000-000000000003', 'thriva', 'gone-3', 'Gone, unknown provider', 50, 'Finger-prick', false, true,
   50, true, true, true, false, false, '2026-11-03 09:00:00+00', '2026-11-03 08:00:00+00', '2026-11-03 07:00:00+00');

-- 5. The row triggers production has on provider_tests that write somewhere.
-- update_updated_at_column() and record_provider_price_change() are production's
-- text. The log trigger is stricter than production's: it writes on any update.
create function public.update_updated_at_column() returns trigger language plpgsql set search_path to 'public' as $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;
create trigger update_provider_tests_updated_at
  before update on public.provider_tests
  for each row execute function public.update_updated_at_column();

create function public.log_test_category_change() returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
begin
  insert into public.product_change_log (provider_test_id, provider_id, change_type)
  values (new.id::text, new.provider_id, 'row_updated');
  return null;
end;
$function$;
create trigger provider_tests_log_category_change
  after update on public.provider_tests
  for each row execute function public.log_test_category_change();

create function public.record_provider_price_change() returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  insert into public.provider_price_changes
    (provider_test_id, provider_id, test_name, old_price, new_price)
  values (new.id, new.provider_id, new.test_name, old.price, new.price);
  return null;
exception when others then
  raise warning 'provider_price_changes: %', sqlerrm;
  return null;
end;
$function$;
create trigger provider_tests_record_price_change
  after update of price on public.provider_tests
  for each row when (old.price is not null and new.price is not null and old.price <> new.price)
  execute function public.record_provider_price_change();

-- 6. The listing and the stored rows before the migrations, to compare with after.
select cache.refresh_unified_provider_tests(true);
create table public.listing_before as select * from public.unified_provider_tests;
create table public.listing_columns_before as
select a.attnum, a.attname, format_type(a.atttypid, a.atttypmod) as type
from pg_attribute a
where a.attrelid = 'public.unified_provider_tests'::regclass and a.attnum > 0 and not a.attisdropped;
create table public.tests_before as
select id, provider_id, is_active, updated_at, scraped_at, last_validated_at, total_expected_cost,
  lab_ukas_accredited, lab_cqc_regulated, lab_iso15189
from public.provider_tests;
