-- Three public-read policies no longer call has_role() for a visitor.
-- (Platform audit of 30/12/2026: DB-5.)
--
-- Why: the policies "curated_test_profiles public read published",
-- "curated_test_profile_biomarkers public read" and
-- "reference_range_contexts public read active" are TO anon, authenticated and
-- read "<the row is public> OR (SELECT has_role((SELECT auth.uid()), 'admin'))".
-- For a row that is not public, Postgres must run has_role() for the visitor.
-- public.has_role() calls private.has_role(), and a visitor holds no USAGE on
-- schema private (has_schema_privilege('anon', 'private', 'USAGE') is false),
-- so the read fails with "permission denied for schema private" where it
-- should return no row. All three tables were empty on 30/12/2026, so no
-- visitor had met the error: the first unpublished profile or unapproved
-- range would have broken the public read of its table.
--
-- After this each of the three has two policies, the pattern provider_tests
-- uses: the public one tests the row alone, and an admin one, TO authenticated
-- only, asks for the role. A visitor and a member read the same rows as
-- before, and an admin with two-step sign-in still reads every row.
--
-- The only other policy that names a visitor and calls has_role() is
-- user_sessions.insert_user_sessions. A visitor holds no INSERT on that
-- table, so it is never evaluated for one.
--
-- Live data: none changed. The three tables are empty.
--
-- Undo:
--   drop policy "curated_test_profiles admin read all" on public.curated_test_profiles;
--   drop policy "curated_test_profile_biomarkers admin read all" on public.curated_test_profile_biomarkers;
--   drop policy "reference_range_contexts admin read all" on public.reference_range_contexts;
--   alter policy "curated_test_profiles public read published" on public.curated_test_profiles
--     using (is_published or (select has_role((select auth.uid()), 'admin'::app_role)));
--   alter policy "curated_test_profile_biomarkers public read" on public.curated_test_profile_biomarkers
--     using (exists (select 1 from curated_test_profiles p
--                    where p.id = curated_test_profile_biomarkers.curated_test_profile_id and p.is_published)
--            or (select has_role((select auth.uid()), 'admin'::app_role)));
--   alter policy "reference_range_contexts public read active" on public.reference_range_contexts
--     using ((is_active and governance_status = 'approved')
--            or (select has_role((select auth.uid()), 'admin'::app_role)));

alter policy "curated_test_profiles public read published" on public.curated_test_profiles
  using (is_published);
drop policy if exists "curated_test_profiles admin read all" on public.curated_test_profiles;
create policy "curated_test_profiles admin read all" on public.curated_test_profiles
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

alter policy "curated_test_profile_biomarkers public read" on public.curated_test_profile_biomarkers
  using (exists (
    select 1 from public.curated_test_profiles p
    where p.id = curated_test_profile_biomarkers.curated_test_profile_id and p.is_published
  ));
drop policy if exists "curated_test_profile_biomarkers admin read all" on public.curated_test_profile_biomarkers;
create policy "curated_test_profile_biomarkers admin read all" on public.curated_test_profile_biomarkers
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

alter policy "reference_range_contexts public read active" on public.reference_range_contexts
  using (is_active and governance_status = 'approved');
drop policy if exists "reference_range_contexts admin read all" on public.reference_range_contexts;
create policy "reference_range_contexts admin read all" on public.reference_range_contexts
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
