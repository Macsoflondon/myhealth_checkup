-- A clinician review is stored only when the provider's own page states it.
--
-- What it changes
--   1. provider_tests.gp_review_included loses its default of true (migration
--      20260805172440). A row that says nothing now holds null, "not stated".
--   2. Every row whose true came from that default, or from a value typed
--      into a sync, is set to null. The only writer that ever wrote true on
--      evidence is the live syncs' new-test path, since 29/12/2026: it leaves
--      a 'listed_auto' row in product_change_log. Those rows keep their value.
--   Nothing else on any row changes, and nothing is written to any log or
--   history table: the block checks both and stops if either is not so.
--
-- Why
--   The test page shows "Clinical review included" from this column
--   (ProviderTestDetailTemplate.tsx). Read with SELECT on 31/12/2026: 946 of
--   953 rows held true, 758 of the 765 listed tests. The writers of the
--   column, from the repository's history:
--     - the column default, for every row a writer did not set;
--     - a typed true for every Medichecks test (medichecks-scraper from
--       21/07/2026, then mhc-medichecks-sync), whose feed states no review;
--     - the Apify path (last run 05/09/2026), which copied the field from an
--       outside dataset when it held one;
--     - the live syncs' new-test path since 29/12/2026, which wrote true only
--       where the page said so and null otherwise. It added 23 tests, all on
--       29/12/2026: 18 hold true, 5 hold null.
--   So 928 rows claim a review that nothing read: 740 listed (Clinilabs 139,
--   Goodbody Clinic 58, Lola Health 95, London Health Company 14, London
--   Medical Laboratory 35, Medical Diagnosis 151, Medichecks 192, Randox 44,
--   EDGE 12) and 188 not listed. Three of them are Lola Health tests whose
--   own description says the test "does not include a doctor review".
--   The 18 kept: Goodbody Clinic 3, London Health Company 13, London Medical
--   Laboratory 2. The two rows that hold false are left to the next sync.
--
-- From the next run on, each live sync writes this column from what it reads:
-- true, false or null (supabase/functions/_shared/scrape/clinician-review.ts).
--
-- Safe to run twice. On an empty copy it only drops the default.
--
-- Undo:
--   update public.provider_tests t set gp_review_included = true
--     from private.gp_review_included_before_20261231 s where s.provider_test_id = t.id;
--   alter table public.provider_tests alter column gp_review_included set default true;
--   drop table private.gp_review_included_before_20261231;

create schema if not exists private;

alter table public.provider_tests alter column gp_review_included drop default;

comment on column public.provider_tests.gp_review_included is
  'What the provider''s own page says about a clinician reviewing the results: true when it states one, false when it states there is none, null when it states neither. Written by the price syncs. Never a default.';

-- The rows this migration changes, as they stood, so it can be undone.
create table if not exists private.gp_review_included_before_20261231 (
  provider_test_id uuid primary key,
  recorded_at timestamptz not null default now()
);
alter table private.gp_review_included_before_20261231 enable row level security;
revoke all on private.gp_review_included_before_20261231 from public, anon, authenticated;
comment on table private.gp_review_included_before_20261231 is
  'The tests whose gp_review_included was true before migration 20270102174337 set it to null, because no reader had found a clinician review on the provider''s page. Kept so the change can be undone.';

-- The row triggers of provider_tests move updated_at (the sitemap's date) and
-- can write log rows. This correction is not a change to a test, so they are
-- switched off for this one statement and back on, in one block: if anything
-- fails, all of it is undone. Only postgres, the table's owner, can do this.
do $$
declare
  v_quiet text[];
  v_name text;
  v_before text;
  v_after text;
  v_logs_before bigint;
  v_logs_after bigint;
  v_rows bigint;
begin
  select coalesce(array_agg(t.tgname order by t.tgname), '{}') into v_quiet
  from pg_catalog.pg_trigger t
  where t.tgrelid = 'public.provider_tests'::regclass
    and not t.tgisinternal
    and t.tgenabled = 'O'
    and (t.tgtype & 1) = 1    -- for each row
    and (t.tgtype & 16) = 16; -- on update
  foreach v_name in array v_quiet loop
    execute format('alter table public.provider_tests disable trigger %I', v_name);
  end loop;

  -- Every column but the one being corrected, on every row.
  select md5(coalesce(string_agg(md5((to_jsonb(t) - 'gp_review_included')::text), ',' order by t.id), ''))
    into v_before
  from public.provider_tests t;
  select (select count(*) from public.product_change_log)
       + (select count(*) from public.provider_test_history)
       + (select count(*) from public.provider_price_changes)
    into v_logs_before;

  with written_on_evidence as (
    select distinct l.provider_test_id
    from public.product_change_log l
    where l.change_type = 'listed_auto'
      -- The syncs whose new-test path read the page for a review. Medichecks
      -- typed true, and a new Lola Health test took the column's default.
      and l.changed_by in ('mhc-shopify-rich-sync', 'mhc-shopify-sync', 'mhc-lml-scrape',
                           'mhc-page-scrape', 'mhc-randox-scrape')
      and l.provider_id <> 'lola-health'
  ), cleared as (
    update public.provider_tests t
    set gp_review_included = null
    where t.gp_review_included is true
      and not exists (
        select 1 from written_on_evidence w where w.provider_test_id = t.id::text)
    returning t.id
  ), recorded as (
    insert into private.gp_review_included_before_20261231 (provider_test_id)
    select id from cleared
    on conflict (provider_test_id) do nothing
  )
  select count(*) into v_rows from cleared;

  select md5(coalesce(string_agg(md5((to_jsonb(t) - 'gp_review_included')::text), ',' order by t.id), ''))
    into v_after
  from public.provider_tests t;
  select (select count(*) from public.product_change_log)
       + (select count(*) from public.provider_test_history)
       + (select count(*) from public.provider_price_changes)
    into v_logs_after;
  if v_after is distinct from v_before then
    raise exception 'The clinician review column was corrected, but another column of provider_tests changed. Nothing was changed.';
  end if;
  if v_logs_after is distinct from v_logs_before then
    raise exception 'The clinician review column was corrected, but a log or history row was written. Nothing was changed.';
  end if;

  foreach v_name in array v_quiet loop
    execute format('alter table public.provider_tests enable trigger %I', v_name);
  end loop;
  raise notice 'provider_tests: gp_review_included set to not stated on % rows', v_rows;
end $$;
