-- Stand-ins plus scenario checks for supabase/migrations/20270102165200_review_score_listings.sql.
-- Run through run-review-listings.sh only. Never load into a real project.
\set ON_ERROR_STOP 1
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
-- As on live: the admin role counts only with two-step sign-in for the admin's own account.
create function public.has_role(_user uuid, _role text) returns boolean language sql stable as
  $$ select _user = '00000000-0000-0000-0000-00000000000a' and _role = 'admin' $$;
create table public.admin_activity_log (
  id uuid primary key default gen_random_uuid(), admin_user_id uuid, action text not null,
  resource_type text, resource_id text, resource_name text, old_value jsonb, new_value jsonb,
  ip_address text, user_agent text, session_id text, success boolean, error_message text,
  created_at timestamptz not null default now());

-- The table as it was before the provider-stated ratings migration, then that migration.
create table public.provider_ratings (
  provider_id text primary key,
  source text not null default 'trustpilot',
  source_url text,
  rating numeric(2,1) check (rating is null or (rating >= 0 and rating <= 5)),
  review_count integer check (review_count is null or review_count >= 0),
  checked_at timestamptz,
  last_attempt_at timestamptz,
  last_status text,
  last_error text,
  updated_at timestamptz not null default now()
);
alter table public.provider_ratings enable row level security;
grant select on public.provider_ratings to anon, authenticated;
grant all on public.provider_ratings to service_role;
insert into public.provider_ratings (provider_id) values
  ('medichecks'), ('goodbody-clinic'), ('london-health-company'), ('lola-health'), ('clinilabs'), ('randox'),
  ('medical-diagnosis'), ('london-medical-laboratory'), ('sports-blood-tests');
\ir ../../supabase/migrations/20270102125200_provider_stated_ratings.sql
comment on table public.provider_ratings is
  'One row per provider: the overall review score the provider states on its own website, not verified by us. Written only by refresh-trustpilot-ratings (service role), which reads the provider''s page every six hours and never a review platform.';
-- The four scores on live on 02/01/2027.
update public.provider_ratings r set is_provider_stated = true, source = v.source, source_url = v.url,
  rating = v.rating, review_count = v.reviews, checked_at = now(), last_status = 'ok', last_error = null
from (values ('lola-health', 'trustpilot', 'https://lolahealth.com/', 4.5, null::int),
  ('goodbody-clinic', 'trustpilot', 'https://goodbodyclinic.com/', 4.8, null),
  ('medichecks', 'feefo', 'https://www.medichecks.com/', 4.7, null),
  ('clinilabs', 'google', 'https://www.clinilabs.co.uk/', 4.9, 383)) v(id, source, url, rating, reviews)
where r.provider_id = v.id;

create view public.rules as
  select policyname::text a, roles::text b, cmd::text c, qual d from pg_policies where tablename = 'provider_ratings'
  union all select conname, '', '', pg_get_constraintdef(oid) from pg_constraint
    where conrelid = 'public.provider_ratings'::regclass
  union all select column_name, data_type, is_nullable, coalesce(column_default, '')
    from information_schema.columns where table_name = 'provider_ratings'
  union all select 'comment', '', '', obj_description('public.provider_ratings'::regclass)
  union all select proname, '', '', '' from pg_proc where proname like 'admin\_%score%';
create table public.rules_before as select * from public.rules;

create function public.check_that(_what text, _got text, _want text) returns text language plpgsql as $$
begin
  if _got is distinct from _want then raise exception 'FAIL: % gave [%], not [%]', _what, _got, _want; end if;
  return 'ok: ' || _what;
end $$;
-- Runs one statement as a caller and gives its first value, or why it was refused.
create function public.as_caller(_role text, _claims text, _sql text) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('request.jwt.claims', _claims, true);
  execute format('set local role %I', _role);
  begin execute _sql into r;
  exception when others then
    reset role;
    return case sqlstate when '23514' then 'refused' when '42501' then 'not allowed: ' || sqlerrm else sqlerrm end;
  end;
  reset role;
  return coalesce(r, 'nothing');
end $$;
create function public.shown_to(_role text) returns text language sql as $$
  select public.as_caller(_role, '{}', $q$select string_agg(concat_ws(' ', provider_id, rating, source), ', ' order by provider_id) from public.provider_ratings$q$) $$;
-- What the function writes after reading a page.
create function public.store(_id text, _source text, _listing text) returns text language sql as $$
  select public.as_caller('service_role', '{}', format(
    'update public.provider_ratings set is_provider_stated = true, source = %L, source_url = ''https://provider.example/'', listing_url = %L, rating = 4.5, checked_at = now(), last_status = ''ok'' where provider_id = %L returning ''stored''',
    _source, _listing, _id)) $$;
create function public.hide(_role text, _claims text, _hidden text, _reason text, _id text default 'lola-health') returns text language sql as $$
  select public.as_caller(_role, _claims, format('select ''done'' from public.admin_set_provider_score_hidden(%L, %s, %L)', _id, _hidden, _reason)) $$;
\set admin '''{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal2"}'''
\set admin_one_step '''{"sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}'''
\set member '''{"sub":"00000000-0000-0000-0000-00000000000b","aal":"aal2"}'''
\set why '''Report of 02/01/2027: the score looks wrong.'''

\ir ../../supabase/migrations/20270102165200_review_score_listings.sql

select check_that('no score without a listing is left', (select count(*)::text from provider_ratings
  where num_nonnulls(source, source_url, rating, review_count, checked_at) > 0 or is_provider_stated), '0');
select check_that('all nine rows are kept', (select count(*)::text from provider_ratings), '9');
select check_that('a visitor sees no score before the next check', shown_to('anon'), 'nothing');
select check_that('rows that never had a score keep their reason', (select count(*)::text from provider_ratings
  where last_status = 'not_stated'), '5');

select check_that('a score is stored with a Trustpilot listing', store('lola-health', 'trustpilot', 'https://uk.trustpilot.com/review/lolahealth.co'), 'stored');
select check_that('and with a Feefo one', store('medichecks', 'feefo', 'https://www.feefo.com/en-GB/reviews/medichecks'), 'stored');
select check_that('and with a Google maps one', store('clinilabs', 'google', 'https://www.google.com/maps/place/Clinilabs/@51.5,-0.1,17z'), 'stored');
select check_that('a score without a listing is refused', store('randox', 'trustpilot', null), 'refused');
select check_that('so the earlier function can store nothing', as_caller('service_role', '{}',
  'update public.provider_ratings set is_provider_stated = true, source = ''google'', source_url = ''https://x'', rating = 4, checked_at = now() where provider_id = ''randox'' returning 1'), 'refused');
select check_that('a listing on another platform is refused', store('randox', 'feefo', 'https://uk.trustpilot.com/review/a.com'), 'refused');
select check_that('a share link that hides where it leads is refused', store('randox', 'google', 'https://share.google/1QX1WY85DiFiLB4Yw'), 'refused');
select check_that('a look-alike address is refused', store('randox', 'trustpilot', 'https://uk.trustpilot.com.example/review/a.com'), 'refused');
select check_that('a visitor sees the scores with a listing', shown_to('anon'),
  'clinilabs 4.5 google, lola-health 4.5 trustpilot, medichecks 4.5 feefo');
select check_that('a check that finds no link clears a score', as_caller('service_role', '{}',
  'update public.provider_ratings set is_provider_stated = false, source = null, source_url = null, listing_url = null, rating = null, review_count = null, checked_at = null, last_status = ''no_listing_link'', last_error = ''no link'' where provider_id = ''medichecks'' returning ''cleared'''), 'cleared');
update provider_ratings set checked_at = now() - interval '61 days' where provider_id = 'clinilabs';
select check_that('a visitor sees neither that one nor one 61 days old', shown_to('anon'), 'lola-health 4.5 trustpilot');

select check_that('a signed-out visitor cannot remove a score', (hide('anon', '{}', 'true', :why) like 'not allowed%')::text, 'true');
select check_that('nor can a member', hide('authenticated', :member, 'true', :why), 'not allowed: Admin role required');
select check_that('nor an admin without two-step sign-in', hide('authenticated', :admin_one_step, 'true', :why), 'not allowed: Two-step sign-in required');
select check_that('nobody reads the admin list that way either', concat(
  as_caller('anon', '{}', 'select admin_provider_scores()') like 'not allowed%', ' ',
  as_caller('authenticated', :member, 'select admin_provider_scores()'), ' ',
  as_caller('authenticated', :admin_one_step, 'select admin_provider_scores()')),
  't not allowed: Admin role required not allowed: Two-step sign-in required');
select check_that('a signed-in member cannot write the row itself', (as_caller('authenticated', :admin,
  'update public.provider_ratings set hidden_at = now() returning 1') like 'not allowed%')::text, 'true');
select check_that('the refusals changed and logged nothing', (select count(*) from provider_ratings where hidden_at is not null)::text
  || (select count(*) from admin_activity_log)::text, '00');

select check_that('a reason is needed', hide('authenticated', :admin, 'true', '  short  '), 'Give a reason of 10 to 500 characters');
select check_that('and a known provider', hide('authenticated', :admin, 'true', :why, 'nobody'), 'Unknown provider: nobody');
select check_that('an admin removes one score', hide('authenticated', :admin, 'true', :why), 'done');
select check_that('the visitor no longer sees it', shown_to('anon'), 'nothing');
select check_that('nor does a signed-in member', shown_to('authenticated'), 'nothing');
select check_that('the admin list has all nine, with the reason', as_caller('authenticated', :admin,
  'select concat(jsonb_array_length(a), '' '', jsonb_path_query_first(a, ''$[*] ? (@.provider_id == "lola-health").hidden_reason'') #>> ''{}'') from admin_provider_scores() a'),
  '9 Report of 02/01/2027: the score looks wrong.');
select check_that('the next check still stores what it reads', store('lola-health', 'trustpilot', 'https://uk.trustpilot.com/review/lolahealth.co'), 'stored');
select check_that('and the score stays removed', shown_to('anon'), 'nothing');
select check_that('it cannot be removed twice', hide('authenticated', :admin, 'true', :why), 'This score is already removed');
select check_that('an admin puts it back', hide('authenticated', :admin, 'false', 'Checked against the listing: correct.'), 'done');
select check_that('the visitor sees it again', shown_to('anon'), 'lola-health 4.5 trustpilot');
select check_that('both steps are logged with who and why', (select string_agg(concat_ws(' ', action, resource_id, right(admin_user_id::text, 1), new_value ->> 'reason'), ' | ' order by action) from admin_activity_log),
  'review_score_removed lola-health a Report of 02/01/2027: the score looks wrong. | review_score_restored lola-health a Checked against the listing: correct.');

select check_that('a score is removed before the rollback', hide('authenticated', :admin, 'true', :why), 'done');
\i :rollback

select check_that('the rollback restores every column, rule and comment', (select count(*)::text from (
  (table rules_before except table rules) union all (table rules except table rules_before)) d), '0');
select check_that('and a removed score does not come back with it', shown_to('anon'), 'nothing');
select check_that('the earlier function can store again', as_caller('service_role', '{}',
  'update public.provider_ratings set is_provider_stated = true, source = ''google'', source_url = ''https://x'', rating = 4, checked_at = now() where provider_id = ''randox'' returning ''stored'''), 'stored');
select 'ALL PASSED';
