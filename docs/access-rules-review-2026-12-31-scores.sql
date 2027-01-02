-- Approved by the owner on 02/01/2027 as migration 20270102114100.
-- Final file: supabase/migrations/20270102114100_hide_provider_test_scores_and_inactive_products.sql.
-- GitHub integration applies it after the commit reaches GitHub; live verification is separate.
-- Tested on a throwaway local database: scripts/sql-tests/run-public-score-columns.sh.
--
-- ORDER: publish the site first, then apply. The test page's provider comparison and
-- /medichecks/mens-health used to ask for every column of provider_tests. The published pages that
-- still do that are refused once this is applied.
--
-- 1. provider_tests: a copy of each provider's Trustpilot score sits on 264 active listings, last
--    checked on 09/11/2026. Nothing refreshes it and no page reads it: the site takes scores from
--    provider_ratings only. A row policy cannot hide a column, so signed-out visitors and signed-in
--    members get read access to every other column, and none to these three. The server key keeps
--    full access, so the price syncs and the history snapshots are unchanged.
--    A column added to provider_tests later is private until it is granted:
--      grant select (new_column) on public.provider_tests to anon, authenticated;
-- 2. provider_biomarker_products (unused, 0 rows): the public can read only active products. Admins
--    with two-step sign-in still read all of them. Same rule as categories.
--
-- After applying, check as a signed-out visitor:
--   /rest/v1/provider_tests?select=trustpilot_rating&limit=1   is refused (permission denied)
--   /rest/v1/provider_tests?select=id,test_name,price&limit=1  returns a row
--   /rest/v1/unified_provider_tests?select=*&limit=1           returns a row
-- Rollback is at the bottom.

begin;

do $$
declare
  v_private constant text[] :=
    array['trustpilot_rating', 'trustpilot_review_count', 'trustpilot_last_checked'];
  v_public text;
begin
  select string_agg(quote_ident(attname), ', ' order by attnum) into v_public
  from pg_attribute
  where attrelid = 'public.provider_tests'::regclass
    and attnum > 0 and not attisdropped
    and attname <> all (v_private);
  revoke select on public.provider_tests from anon, authenticated;
  execute format('grant select (%s) on public.provider_tests to anon, authenticated', v_public);
end $$;

drop policy if exists "Biomarker products are publicly readable" on public.provider_biomarker_products;
create policy "Biomarker products are publicly readable" on public.provider_biomarker_products
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "Admins read all biomarker products" on public.provider_biomarker_products;
create policy "Admins read all biomarker products" on public.provider_biomarker_products
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

commit;

-- Rollback:
-- begin;
-- revoke select on public.provider_tests from anon, authenticated; -- clears the column grants too
-- grant select on public.provider_tests to anon, authenticated;
-- drop policy if exists "Admins read all biomarker products" on public.provider_biomarker_products;
-- drop policy if exists "Biomarker products are publicly readable" on public.provider_biomarker_products;
-- create policy "Biomarker products are publicly readable" on public.provider_biomarker_products
--   for select using (true);
-- commit;
