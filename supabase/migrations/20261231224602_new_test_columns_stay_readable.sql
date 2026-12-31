-- The three columns this release adds to provider_tests stay readable by a
-- visitor, whichever of two changes reaches production first.
--
-- The other change is the owner's draft docs/access-rules-review-2026-12-31-scores.sql
-- (written 31/12/2026, not applied when this was written). It makes three old
-- score columns of provider_tests private. A row rule cannot hide a column, so
-- it takes away the public's read access to the whole table and grants each
-- column that exists at that moment, one by one. Its own note: "A column added
-- to provider_tests later is private until it is granted."
--
-- This release adds three columns to that table:
--   earlier_slugs (20261231224538)
--   biomarker_count_qualifier, food_count (20261231224540)
-- A test page finds its test by reading earlier_slugs as a visitor
-- (src/utils/testSlugLookup.ts). If the draft is applied first, the columns
-- arrive after its grants, the read is refused and no test page opens by its
-- name. If this release is applied first, the draft grants them itself.
--
-- This file makes the first order safe and changes nothing in the second: a
-- grant on a column, beside a grant on the whole table, adds no access. All
-- three are facts the site shows.
--
-- No data changes. Safe to run twice.
-- Undo: revoke select (earlier_slugs, biomarker_count_qualifier, food_count)
--   on public.provider_tests from anon, authenticated;

grant select (earlier_slugs, biomarker_count_qualifier, food_count)
  on public.provider_tests to anon, authenticated;
