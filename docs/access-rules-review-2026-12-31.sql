-- Approved by the owner on 31/12/2026 as migration 20261231171300.
-- Final file: supabase/migrations/20261231171300_limit_public_ratings_and_categories_reads.sql.
-- GitHub integration applies it after the commit reaches GitHub; live verification is separate.
-- Tested on a throwaway local database: scripts/sql-tests/run-public-reads.sh.
--
-- 1. Provider ratings: the public can read only ratings the site shows. That is a score with at least
--    one review, checked in the last 60 days. Keep the 60 in step with MAX_RATING_AGE_DAYS in
--    src/services/provider-ratings-service.ts. refresh-trustpilot-ratings uses the server key, which
--    this rule does not limit.
-- 2. Categories: the public can read only active categories. Admins with two-step sign-in still read
--    all of them. Live check 31/12/2026: 123 categories, none inactive, so no page changes.
--
-- After applying, check as a signed-out visitor that these return 0 rows:
--   /rest/v1/categories?is_active=eq.false&select=id
--   /rest/v1/provider_ratings?checked_at=lt.<60 days ago>&select=provider_id
-- Rollback is at the bottom.

begin;

drop policy if exists "Public can read verified provider ratings" on public.provider_ratings;
create policy "Public can read verified provider ratings" on public.provider_ratings
  for select to anon, authenticated
  using (
    rating is not null
    and review_count > 0
    and checked_at >= now() - interval '60 days'
  );

drop policy if exists "Categories are publicly readable" on public.categories;
create policy "Categories are publicly readable" on public.categories
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "Admins read all categories" on public.categories;
create policy "Admins read all categories" on public.categories
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

commit;

-- Rollback:
-- begin;
-- drop policy if exists "Public can read verified provider ratings" on public.provider_ratings;
-- create policy "Public can read verified provider ratings" on public.provider_ratings
--   for select to anon, authenticated using (rating is not null);
-- drop policy if exists "Admins read all categories" on public.categories;
-- drop policy if exists "Categories are publicly readable" on public.categories;
-- create policy "Categories are publicly readable" on public.categories for select using (true);
-- commit;
