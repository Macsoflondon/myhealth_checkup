-- Stand-ins plus scenario checks for the provider-stated ratings draft.
-- Run through run-provider-stated-ratings.sh only. Never load into a real project.
\set ON_ERROR_STOP 1
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
grant usage on schema public to anon, authenticated, service_role;

-- The table, rule and nine rows as read on live on 02/01/2027.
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
create policy "Public can read verified provider ratings" on public.provider_ratings
  for select to anon, authenticated
  using (rating is not null and review_count > 0 and checked_at >= now() - interval '60 days');
insert into public.provider_ratings (provider_id, source_url, rating, review_count, checked_at, last_status) values
  ('medichecks', 'https://uk.trustpilot.com/review/www.medichecks.com', 4.5, 2819, '2026-11-09T20:08:52.87+00:00', 'no_key'),
  ('goodbody-clinic', 'https://uk.trustpilot.com/review/goodbodyclinic.com', 4.8, 4668, '2026-11-09T20:09:37.327+00:00', 'no_key'),
  ('london-health-company', 'https://uk.trustpilot.com/review/londonhealthcompany.co.uk', 4, 886, '2026-11-09T20:09:32.736+00:00', 'no_key');
insert into public.provider_ratings (provider_id, last_status) values
  ('lola-health', 'no_key'), ('clinilabs', 'no_key'), ('randox', 'no_key'), ('medical-diagnosis', 'no_key'),
  ('london-medical-laboratory', 'no_key'), ('sports-blood-tests', 'no_key');
create table public.scores_before as
  select provider_id, source, source_url, rating, review_count, checked_at from public.provider_ratings;
create view public.rules as
  select policyname, roles::text, cmd, qual from pg_policies where tablename = 'provider_ratings'
  union all select conname, '', '', pg_get_constraintdef(oid) from pg_constraint
    where conrelid = 'public.provider_ratings'::regclass
  union all select column_name, data_type, is_nullable, coalesce(column_default, '')
    from information_schema.columns where table_name = 'provider_ratings';
create table public.rules_before as select * from public.rules;

create function public.check_that(_what text, _got text, _want text) returns text language plpgsql as $$
begin
  if _got is distinct from _want then raise exception 'FAIL: % gave [%], not [%]', _what, _got, _want; end if;
  return 'ok: ' || _what;
end $$;
create function public.seen_by(_role text) returns text language plpgsql as $$
declare r text;
begin
  execute format('set local role %I', _role);
  select string_agg(concat_ws(' ', provider_id, rating, source, review_count), ', ' order by provider_id)
    into r from public.provider_ratings;
  reset role;
  return r;
end $$;
create function public.attempt(_sql text) returns text language plpgsql as $$
begin
  execute 'set local role service_role';
  begin execute _sql; exception when check_violation then reset role; return 'refused'; end;
  reset role;
  return 'stored';
end $$;
-- What the function writes after reading a page.
create function public.store(_id text, _source text, _url text, _rating text, _count text, _checked text, _stated text default 'true')
  returns text language sql as $$
  select public.attempt(format(
    'update provider_ratings set is_provider_stated = %s, source = %L, source_url = %L, rating = %s, review_count = %s, checked_at = %s, last_status = ''ok'', last_error = null where provider_id = %L',
    _stated, _source, _url, _rating, _count, _checked, _id)) $$;

\ir ../../docs/access-rules-review-2027-01-02-provider-stated-ratings.sql

select check_that('no old Trustpilot score is left', (select count(*)::text from provider_ratings
  where num_nonnulls(source, source_url, rating, review_count, checked_at) > 0 or is_provider_stated), '0');
select check_that('all nine rows are kept', (select count(*)::text from provider_ratings), '9');
select check_that('a visitor sees no rating before the first read', seen_by('anon'), null);

select check_that('a score without a number of reviews is stored',
  store('medichecks', 'feefo', 'https://www.medichecks.com/', '4.7', 'null', 'now()'), 'stored');
select check_that('a score with a number of reviews is stored',
  store('clinilabs', 'google', 'https://www.clinilabs.co.uk/', '4.9', '383', 'now()'), 'stored');
select check_that('a score checked 59 days ago is stored',
  store('goodbody-clinic', 'trustpilot', 'https://goodbodyclinic.com/', '4.8', 'null', 'now() - interval ''59 days'''), 'stored');
select check_that('a score checked 61 days ago is stored',
  store('lola-health', 'trustpilot', 'https://lolahealth.com/', '4.5', 'null', 'now() - interval ''61 days'''), 'stored');
select check_that('a visitor sees the recent stated scores only', seen_by('anon'),
  'clinilabs 4.9 google 383, goodbody-clinic 4.8 trustpilot, medichecks 4.7 feefo');
select check_that('a signed-in member sees the same', seen_by('authenticated'), seen_by('anon'));
select check_that('the server key sees all nine rows',
  (array_length(string_to_array(seen_by('service_role'), ', '), 1))::text, '9');

select check_that('a score that is not the provider''s statement is refused',
  store('randox', 'trustpilot', 'https://randoxhealth.com/', '4.7', 'null', 'now()', 'false'), 'refused');
select check_that('a score without a platform is refused',
  attempt('update provider_ratings set is_provider_stated = true, rating = 4, source_url = ''https://x'', checked_at = now() where provider_id = ''randox'''), 'refused');
select check_that('another platform is refused',
  store('randox', 'elsewhere', 'https://randoxhealth.com/', '4.7', 'null', 'now()'), 'refused');
select check_that('a score without a page is refused',
  attempt('update provider_ratings set is_provider_stated = true, rating = 4, source = ''google'', checked_at = now() where provider_id = ''randox'''), 'refused');
select check_that('a score without a check date is refused',
  store('randox', 'google', 'https://randoxhealth.com/', '4.7', 'null', 'null'), 'refused');
select check_that('a score below 1 is refused',
  store('randox', 'google', 'https://randoxhealth.com/', '0.9', 'null', 'now()'), 'refused');
select check_that('no reviews is refused as a number of reviews',
  store('randox', 'google', 'https://randoxhealth.com/', '4.7', '0', 'now()'), 'refused');
select check_that('a failed check keeps the score',
  attempt('update provider_ratings set last_status = ''score_not_found'', last_error = ''changed'' where provider_id = ''medichecks'''), 'stored');
select check_that('and the visitor still sees it', split_part(seen_by('anon'), ', ', 3), 'medichecks 4.7 feefo');

\i :rollback

select check_that('the rollback restores every score, source and date', (select count(*)::text from (
  (table scores_before except select provider_id, source, source_url, rating, review_count, checked_at from provider_ratings)
  union all
  (select provider_id, source, source_url, rating, review_count, checked_at from provider_ratings except table scores_before)) d), '0');
select check_that('the rollback restores the rule, constraints and columns', (select count(*)::text from (
  (table rules_before except table rules) union all (table rules except table rules_before)) d), '0');
select 'ALL PASSED';
