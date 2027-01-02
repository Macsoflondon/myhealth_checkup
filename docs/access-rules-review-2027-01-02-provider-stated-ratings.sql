-- Approved by the owner on 02/01/2027 as migration 20270102125200.
-- Final file: supabase/migrations/20270102125200_provider_stated_ratings.sql.
-- GitHub integration applies it after the commit reaches GitHub; live verification is separate.
-- Tested on a throwaway local database, with its rollback:
--   scripts/sql-tests/run-provider-stated-ratings.sh.
--
-- Provider ratings become the score each provider states on its own website, with the review platform
-- it names there (Trustpilot, Feefo or Google). Nothing is read from a review platform.
--
-- 1. New column is_provider_stated. A score can be stored only as a provider's own statement: with its
--    platform (source), the page it came from (source_url), a check date and a value from 1 to 5. The
--    number of reviews is optional.
-- 2. The three scores read from Trustpilot on 09/11/2026 are removed (medichecks 4.5, goodbody-clinic
--    4.8, london-health-company 4.0). They are not statements by the provider, and two of those
--    providers now get another source. Their exact values are in the rollback below.
-- 3. All nine rows said source = 'trustpilot', also where no score was ever read. They now name a
--    platform only once a score is stored.
-- 4. The public read rule no longer asks for a number of reviews, and returns only provider-stated
--    scores checked in the last 60 days. Keep the 60 in step with MAX_RATING_AGE_DAYS in
--    src/services/provider-ratings-service.ts.
-- The cron job refresh-provider-ratings keeps its name, schedule and command.
--
-- ORDER: publish the site first. The pages published before this change call every score "Trustpilot",
-- so a stored Feefo or Google score would carry the wrong name there. Then deploy
-- refresh-trustpilot-ratings (until this migration is applied it asks no provider and stores nothing),
-- then apply this, then run the function once or wait for 02:50.
--
-- After applying, check as a signed-out visitor that
--   /rest/v1/provider_ratings?select=provider_id,source,source_url,rating,review_count,checked_at
-- returns no row, and after the next run only the providers that state a score.
-- Rollback is at the bottom.

begin;

alter table public.provider_ratings
  add column is_provider_stated boolean not null default false,
  alter column source drop default,
  alter column source drop not null;

update public.provider_ratings set
  source = null,
  source_url = null,
  rating = null,
  review_count = null,
  checked_at = null,
  last_status = case when provider_id in ('lola-health', 'goodbody-clinic', 'medichecks', 'clinilabs')
    then 'not_checked' else 'not_stated' end,
  last_error = case when provider_id in ('lola-health', 'goodbody-clinic', 'medichecks', 'clinilabs')
    then 'The provider''s website has not been read yet.'
    else 'The provider''s homepage showed no overall score with its review platform on 02/01/2027.' end,
  updated_at = now();

alter table public.provider_ratings
  add constraint provider_ratings_source_check
    check (source in ('trustpilot', 'feefo', 'google')),
  add constraint provider_ratings_stated_check check (
    case when rating is null then not is_provider_stated
    else is_provider_stated
      and rating between 1 and 5
      and source is not null
      and source_url is not null
      and checked_at is not null
      and (review_count is null or review_count > 0)
    end);

drop policy if exists "Public can read verified provider ratings" on public.provider_ratings;
create policy "Public can read provider-stated ratings" on public.provider_ratings
  for select to anon, authenticated
  using (
    is_provider_stated
    and rating is not null
    and checked_at >= now() - interval '60 days'
  );

comment on table public.provider_ratings is
  'One row per provider: the overall review score the provider states on its own website, not verified by us. Written only by refresh-trustpilot-ratings (service role), which reads the provider''s page once a day and never a review platform.';
comment on column public.provider_ratings.is_provider_stated is
  'True when rating is the provider''s own statement, read from source_url.';
comment on column public.provider_ratings.source is
  'The review platform the provider names beside its score: trustpilot, feefo or google.';
comment on column public.provider_ratings.source_url is
  'The page of the provider''s own website that states the score.';
comment on column public.provider_ratings.review_count is
  'Number of reviews, only when the provider states it beside the score.';
comment on column public.provider_ratings.checked_at is
  'When the provider''s page last stated this score. Unchanged when a check fails; see last_status and last_error.';

commit;

-- Rollback (removes the provider-stated scores and restores the nine rows, rule and comment of
-- 02/01/2027; afterwards the site shows no rating and the function stores nothing):
-- begin;
-- drop policy if exists "Public can read provider-stated ratings" on public.provider_ratings;
-- alter table public.provider_ratings
--   drop constraint provider_ratings_stated_check,
--   drop constraint provider_ratings_source_check,
--   drop column is_provider_stated;
-- update public.provider_ratings set source = 'trustpilot', source_url = null, rating = null,
--   review_count = null, checked_at = null, last_status = 'not_checked', last_error = null;
-- update public.provider_ratings r set source_url = old.url, rating = old.rating,
--   review_count = old.reviews, checked_at = old.checked
-- from (values
--   ('medichecks', 'https://uk.trustpilot.com/review/www.medichecks.com', 4.5, 2819,
--     timestamptz '2026-11-09T20:08:52.87+00:00'),
--   ('goodbody-clinic', 'https://uk.trustpilot.com/review/goodbodyclinic.com', 4.8, 4668,
--     timestamptz '2026-11-09T20:09:37.327+00:00'),
--   ('london-health-company', 'https://uk.trustpilot.com/review/londonhealthcompany.co.uk', 4.0, 886,
--     timestamptz '2026-11-09T20:09:32.736+00:00')
-- ) as old(id, url, rating, reviews, checked)
-- where r.provider_id = old.id;
-- alter table public.provider_ratings
--   alter column source set default 'trustpilot',
--   alter column source set not null;
-- create policy "Public can read verified provider ratings" on public.provider_ratings
--   for select to anon, authenticated
--   using (rating is not null and review_count > 0 and checked_at >= now() - interval '60 days');
-- comment on table public.provider_ratings is 'One row per provider: star rating and review count scraped from the public review source. Written only by refresh-trustpilot-ratings (service role). checked_at is the last successful scrape.';
-- comment on column public.provider_ratings.source is null;
-- comment on column public.provider_ratings.source_url is null;
-- comment on column public.provider_ratings.review_count is null;
-- comment on column public.provider_ratings.checked_at is null;
-- commit;
