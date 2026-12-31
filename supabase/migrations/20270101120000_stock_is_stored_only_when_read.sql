-- A test's stock is stored only when a sync read it.
--
-- What it changes
--   1. provider_tests.in_stock loses its default of true (migration
--      20260721105637). A new row whose page states no stock holds null, "not
--      known", as public.unified_provider_tests already documents.
--   2. The EDGE rows (provider sports-blood-tests) that hold true are set to
--      null. mhc-edge-sync never reads stock, so each true is the default.
--      Every other live sync writes true or false from the page or feed.
--
-- Why
--   Category pages and test pages tell search engines "InStock" where this
--   column is true. Read with SELECT on 31/12/2026: the default is true, and
--   the 12 listed EDGE tests hold true that nothing read. Null counts as on
--   sale everywhere, so no page, price or ranking changes.
--
-- updated_at (the sitemap's date) does not move: the row trigger that sets it
-- is off for this one statement. Safe to run twice, and on an empty copy.
--
-- Undo:
--   update public.provider_tests set in_stock = true
--     where provider_id = 'sports-blood-tests' and in_stock is null;
--   alter table public.provider_tests alter column in_stock set default true;

alter table public.provider_tests alter column in_stock drop default;

comment on column public.provider_tests.in_stock is
  'What the provider''s page or feed last said: true on sale, false sold out, null when it says neither. Written by the price syncs. Never a default.';

do $$
declare
  v_dated boolean := exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.provider_tests'::regclass
      and tgname = 'update_provider_tests_updated_at' and tgenabled = 'O');
  v_rows bigint;
begin
  if v_dated then
    alter table public.provider_tests disable trigger update_provider_tests_updated_at;
  end if;
  update public.provider_tests set in_stock = null
    where provider_id = 'sports-blood-tests' and in_stock is true;
  get diagnostics v_rows = row_count;
  if v_dated then
    alter table public.provider_tests enable trigger update_provider_tests_updated_at;
  end if;
  raise notice 'provider_tests: in_stock set to not known on % EDGE rows', v_rows;
end $$;
