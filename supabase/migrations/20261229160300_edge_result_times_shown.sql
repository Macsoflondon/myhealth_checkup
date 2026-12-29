-- EDGE: show the result time its pages state, and correct two that were wrong.
--
-- WHY
--   EDGE's 12 listed tests hold their result time in turnaround_raw only,
--   written by the GitHub price script retired on 27/11/2026. Test cards, the
--   public listing (unified_provider_tests) and the MCP tools read
--   turnaround_days_text, which is empty for these rows, so they show a dash
--   while the test's own page on this site shows the time. The listing does
--   not carry turnaround_raw, so its readers cannot fall back to it.
--
--   All 12 EDGE product pages were read on 29/12/2026. Ten state what the row
--   holds ("Results within 2 working days"). Two do not:
--     Advanced Testosterone  row: "Results in 3 working days"
--                            page: "Results in 2 working days" beside the
--                            price and "Results within 2 working days, once
--                            your blood sample arrives at the lab" in the list
--                            of what you get.
--     RED-S (MyFORM)         row: "Results in 2 working days"
--                            page: "Results in 3 working days" beside the
--                            price and "Results within 3-5 working days, once
--                            your blood sample arrives at the lab" in the list.
--   The row for each held the other's time. For RED-S the page gives a single
--   figure and a range: the range is kept, so the site never promises a
--   result sooner than the provider's fuller statement does.
--
-- WHAT
--   1. The two rows take the time their page states. Each is found by its
--      product address and changed only while it still holds the old text.
--      Days and hours follow the convention of every other provider's rows:
--      the upper end of a range (Goodbody Clinic "Results in 3-5 working
--      days": 5 days, 120 hours).
--   2. turnaround_days_text takes turnaround_raw for every EDGE row whose text
--      is empty, which is not marked "not stated" and whose raw text is a
--      plain "Results in N working days", "Results within N working days" or
--      the same with a range. Every other provider's text column holds the
--      provider's phrase as written, so the phrase is copied as it stands.
--      12 rows on 29/12/2026. No other provider has such a row: Randox's three
--      rows with a raw text only ("24 hours") are marked not stated and stay
--      as they are.
--   Nothing is estimated.
--
-- NOT FIXED HERE
--   mhc-edge-sync is deployed outside this repository and reads the name,
--   price, description and markers of a product, not its result time, so no
--   sync refreshes these times. The lasting fix is for parseEdgeProduct
--   (_shared/scrape/edge-source.ts) to read the time and for the sync to write
--   both columns, at the next deployment of that function.
--
-- ROLLBACK
--   update public.provider_tests set turnaround_days_text = null
--   where provider_id = 'sports-blood-tests' and turnaround_days_text = turnaround_raw;
--   update public.provider_tests
--   set turnaround_raw = 'Results in 3 working days', turnaround_days = 3, turnaround_hours = 72
--   where provider_id = 'sports-blood-tests'
--     and url = 'https://www.sportsbloodtests.co.uk/blood-tests/hormones/advanced-testosterone/';
--   update public.provider_tests
--   set turnaround_raw = 'Results in 2 working days', turnaround_days = 2, turnaround_hours = 48
--   where provider_id = 'sports-blood-tests'
--     and url = 'https://www.sportsbloodtests.co.uk/blood-tests/hormones/myform-reds/';

update public.provider_tests t
set turnaround_raw = 'Results within 2 working days',
    turnaround_days = 2,
    turnaround_hours = 48
where t.provider_id = 'sports-blood-tests'
  and t.url = 'https://www.sportsbloodtests.co.uk/blood-tests/hormones/advanced-testosterone/'
  and t.turnaround_raw = 'Results in 3 working days';

update public.provider_tests t
set turnaround_raw = 'Results within 3-5 working days',
    turnaround_days = 5,
    turnaround_hours = 120
where t.provider_id = 'sports-blood-tests'
  and t.url = 'https://www.sportsbloodtests.co.uk/blood-tests/hormones/myform-reds/'
  and t.turnaround_raw = 'Results in 2 working days';

update public.provider_tests t
set turnaround_days_text = t.turnaround_raw
where t.provider_id = 'sports-blood-tests'
  and nullif(btrim(t.turnaround_days_text), '') is null
  and t.turnaround_not_stated is not true
  and t.turnaround_raw ~* '^results (in|within) [0-9]+(-[0-9]+)? working days?$';
