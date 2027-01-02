-- Stand-ins plus scenario checks for migration 20270102114100.
-- Run through run-public-score-columns.sh only. Never load into a real project.
\set ON_ERROR_STOP 1
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema auth;
grant usage on schema auth, public to anon, authenticated, service_role;
create function auth.jwt() returns jsonb language sql stable as
  $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select (auth.jwt() ->> 'sub')::uuid $$;
create type public.app_role as enum ('admin', 'moderator', 'user');
-- As in production, the admin role counts only after two-step sign-in.
create function public.has_role(_user_id uuid, _role public.app_role) returns boolean
  language sql stable as $$
  select _user_id = '00000000-0000-0000-0000-00000000000a' and auth.jwt() ->> 'aal' = 'aal2' $$;

create table public.provider_tests (
  id int primary key, test_name text, removed_column text, price numeric, is_active boolean,
  trustpilot_rating numeric, trustpilot_review_count int, trustpilot_last_checked timestamptz,
  canonical_category text);
alter table public.provider_tests drop column removed_column;
insert into public.provider_tests values
  (1, 'listed', 49, true, 4.5, 10, now() - interval '61 days', 'thyroid'),
  (2, 'hidden', 59, false, null, null, null, 'thyroid');
create view public.unified_provider_tests with (security_invoker = true) as
  select id, test_name, price from public.provider_tests where is_active;
create table public.provider_biomarker_products (id int primary key, is_active boolean not null);
insert into public.provider_biomarker_products values (1, true), (2, false);
alter table public.provider_tests enable row level security;
alter table public.provider_biomarker_products enable row level security;
-- The privileges and read rules on live, read on 31/12/2026.
grant select on public.provider_tests, public.unified_provider_tests,
  public.provider_biomarker_products to anon, authenticated;
grant all on all tables in schema public to service_role;
create policy "Active provider tests are publicly readable" on public.provider_tests
  for select using (is_active);
create policy "Admins read all provider tests" on public.provider_tests
  for select to authenticated using ((select has_role((select auth.uid()), 'admin')));
create policy "Biomarker products are publicly readable" on public.provider_biomarker_products
  for select using (true);

-- Runs one read as a role and compares its single value, or 'refused'.
create function public.expect(_what text, _role text, _claims text, _sql text, _want text)
  returns text language plpgsql as $$
declare got text;
begin
  perform set_config('request.jwt.claims', _claims, true);
  execute format('set local role %I', _role);
  begin
    execute _sql into got;
  exception when insufficient_privilege then got := 'refused';
  end;
  reset role;
  if got is distinct from _want then
    raise exception 'FAIL: % returned [%], expected [%]', _what, got, _want;
  end if;
  return 'ok: ' || _what;
end $$;

\set member '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}'
\set admin1 '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}'
\set admin2 '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}'
\set products 'select string_agg(id::text, \',\' order by id) from provider_biomarker_products'

select expect('before: a visitor reads a hidden score', 'anon', '',
  'select trustpilot_rating from provider_tests', '4.5');
select expect('before: a visitor reads an inactive product', 'anon', '', :'products', '1,2');

\ir ../../supabase/migrations/20270102114100_hide_provider_test_scores_and_inactive_products.sql

select expect(format('%s cannot read %s', r, c), r, case r when 'anon' then '' else :'admin2' end,
  format('select %I from provider_tests', c), 'refused')
from unnest(array['anon', 'authenticated']) r,
  unnest(array['trustpilot_rating', 'trustpilot_review_count', 'trustpilot_last_checked']) c;
select expect('a visitor cannot find a score by filtering on it', 'anon', '',
  'select id from provider_tests where trustpilot_rating > 4', 'refused');
select expect('a request for every column is refused', 'anon', '',
  'select t::text from (select * from provider_tests) t', 'refused');
select expect('a visitor still reads the other columns, before and after the score', 'anon', '',
  $q$select concat_ws(',', id, test_name, price, is_active, canonical_category) from provider_tests$q$,
  '1,listed,49,t,thyroid');
select expect('a visitor still gets the number of listed tests', 'anon', '',
  'select count(*) from provider_tests', '1');
select expect('the comparison view still answers a visitor in full', 'anon', '',
  'select t::text from (select * from unified_provider_tests) t', '(1,listed,49)');
select expect('an admin with two-step sign-in still reads hidden listings', 'authenticated',
  :'admin2', 'select count(id) from provider_tests', '2');
select expect('the server key still reads the score', 'service_role', '',
  'select trustpilot_rating from provider_tests where id = 1', '4.5');
select expect('the server key still writes and returns a whole row', 'service_role', '',
  'update provider_tests set price = 50 where id = 1 returning trustpilot_review_count', '10');
select expect('a visitor reads active products only', 'anon', '', :'products', '1');
select expect('a member reads active products only', 'authenticated', :'member', :'products', '1');
select expect('an admin without two-step sign-in reads active products only', 'authenticated',
  :'admin1', :'products', '1');
select expect('an admin with two-step sign-in reads every product', 'authenticated',
  :'admin2', :'products', '1,2');
select 'ALL PASSED';
