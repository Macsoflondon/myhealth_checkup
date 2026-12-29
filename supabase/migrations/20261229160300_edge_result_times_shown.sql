-- EDGE: show the result time its pages state.
--
-- WHY
--   EDGE's 12 listed tests hold their result time in turnaround_raw only
--   ("Results in 2 working days", "Results within 2 working days", "Results in
--   3 working days"), written by the GitHub price script retired on
--   27/11/2026. Test cards, the public listing (unified_provider_tests) and
--   the MCP tools read turnaround_days_text, which is empty for these rows, so
--   they show a dash while the test's own page on this site shows the time.
--   The listing does not carry turnaround_raw, so its readers cannot fall back
--   to it.
--   Every other provider's text column holds the provider's phrase as written
--   (Goodbody Clinic: "Results in 1–2 working days"), so the phrase is copied
--   as it stands. Nothing is estimated.
--
-- WHAT
--   12 rows on 29 December 2026: turnaround_days_text takes turnaround_raw
--   where the text is empty, the row is not marked "not stated" and the raw
--   text is a plain "Results in N working days" or "Results within N working
--   days". No other provider has such a row: Randox's three rows with a raw
--   text only ("24 hours") are marked not stated and stay as they are.
--
-- NOT FIXED HERE
--   mhc-edge-sync is deployed outside this repository and reads the name,
--   price, description and markers of a product, not its result time, so no
--   sync refreshes these times. EDGE's Male Runner page still said "Results
--   within 2 working days" on 29/12/2026. The lasting fix is for
--   parseEdgeProduct (_shared/scrape/edge-source.ts) to read the time and for
--   the sync to write both columns, at the next deployment of that function.
--
-- ROLLBACK
--   update public.provider_tests set turnaround_days_text = null
--   where provider_id = 'sports-blood-tests' and turnaround_days_text = turnaround_raw;

update public.provider_tests t
set turnaround_days_text = t.turnaround_raw
where t.provider_id = 'sports-blood-tests'
  and nullif(btrim(t.turnaround_days_text), '') is null
  and t.turnaround_not_stated is not true
  and t.turnaround_raw ~* '^results (in|within) [0-9]+ working days?$';
