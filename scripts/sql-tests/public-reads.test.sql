-- Stand-ins plus scenario checks for migration 20261231171300.
-- Run through run-public-reads.sh only. Never load into a real project.
\set ON_ERROR_STOP 1
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create schema auth;
grant usage on schema auth, public to anon, authenticated;
create function auth.jwt() returns jsonb language sql stable as
  $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select (auth.jwt() ->> 'sub')::uuid $$;
create type public.app_role as enum ('admin', 'moderator', 'user');
-- As in production, the admin role counts only after two-step sign-in.
create function public.has_role(_user_id uuid, _role public.app_role) returns boolean
  language sql stable as $$
  select _user_id = '00000000-0000-0000-0000-00000000000a' and auth.jwt() ->> 'aal' = 'aal2' $$;

create table public.provider_ratings (
  provider_id text primary key, rating numeric(2,1), review_count int, checked_at timestamptz);
insert into public.provider_ratings values
  ('fresh', 4.5, 10, now() - interval '59 days'),
  ('stale', 4.5, 10, now() - interval '61 days'),
  ('unchecked', 4.5, 10, null),
  ('no-reviews', 4.5, 0, now()),
  ('unknown-reviews', 4.5, null, now()),
  ('no-score', null, 10, now());
create table public.categories (slug text primary key, is_active boolean);
insert into public.categories values ('active', true), ('inactive', false), ('unset', null);
alter table public.provider_ratings enable row level security;
alter table public.categories enable row level security;
grant select on public.provider_ratings, public.categories to anon, authenticated;
create policy "Public can read verified provider ratings" on public.provider_ratings
  for select to anon, authenticated using (rating is not null);
create policy "Categories are publicly readable" on public.categories for select using (true);

create function public.check_reads(_who text, _role text, _claims text, _ratings text, _categories text)
  returns text language plpgsql as $$
declare r text; c text;
begin
  perform set_config('request.jwt.claims', _claims, true);
  execute format('set local role %I', _role);
  select string_agg(provider_id, ',' order by provider_id) into r from public.provider_ratings;
  select string_agg(slug, ',' order by slug) into c from public.categories;
  reset role;
  if r is distinct from _ratings or c is distinct from _categories then
    raise exception 'FAIL: % read ratings [%] and categories [%]', _who, r, c;
  end if;
  return 'ok: ' || _who;
end $$;

\set all_ratings 'fresh,no-reviews,stale,unchecked,unknown-reviews'
select check_reads('before the change, a visitor reads hidden rows', 'anon', '',
  :'all_ratings', 'active,inactive,unset');

\ir ../../supabase/migrations/20261231171300_limit_public_ratings_and_categories_reads.sql

select check_reads('a visitor reads only what the site shows', 'anon', '', 'fresh', 'active');
select check_reads('a signed-in member reads only what the site shows', 'authenticated',
  '{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}', 'fresh', 'active');
select check_reads('an admin without two-step sign-in reads only what the site shows', 'authenticated',
  '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}', 'fresh', 'active');
select check_reads('an admin with two-step sign-in reads every category', 'authenticated',
  '{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}', 'fresh', 'active,inactive,unset');
select 'ALL PASSED';
