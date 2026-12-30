# Edge functions outside the repository

Inventory supplied by the site owner on 22/11/2026. Absence from this repository does not mean a function is inactive. Do not replace or retire a live function on that assumption.

## Live, not yet in the repository

Inventory reconciled with owner-supplied deployment evidence on 27/11/2026. These five functions are deployed straight from the Supabase dashboard or CLI, not from this repository, so a push to `main` does not redeploy them. Their source is kept as reference copies under `docs/edge-functions-outside-repo/`, byte for byte as deployed. ESLint ignores that folder so the copies stay identical to what runs.

| Function                   | Purpose                                                                                                                                 | Invocation                                                                  | Authentication                                                                            | Deployed version | Last deployed                                     |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------- |
| `blog-aggregate`           | Reads provider blog feeds and upserts `provider_blog_posts`                                                                             | Daily pg_cron job `aggregate-provider-blogs`                                | Service-role credential, checked in code                                                  | 12               | 27/11/2026 03:03 UTC                              |
| `provider-test-image-sync` | Copies provider product images into the `provider-test-images` bucket and links them on `provider_tests` (modes `pair`, `rehost`, `og`) | Manual                                                                      | `x-mhc-sync-secret` header against Vault `mhc_sync_secret`, through `_shared/mhc-auth.ts` | 8                | 27/11/2026 21:01 UTC                              |
| `landing-signup`           | Public signup form and confirmation email; writes `landing_signups`                                                                     | Public form                                                                 | Anonymous; `verify_jwt = false`; per-address rate limit                                   | 7                | 17/12/2026                                        |
| `mhc-edge-sync`            | Refreshes exact EDGE product prices through shared provider upsert; confirms 404/410 before deactivation and logs `scrape_runs`         | Six-hourly pg_cron `mhc-edge` (minute 32) and admin manual price-sync queue | `verify_jwt = false`; `x-mhc-sync-secret` checked against Vault by `_shared/mhc-auth.ts`  | 1                | 27/11/2026 (owner deployed; success at 21:36 UTC) |
| `mhc-biomarker-extract`    | Biomarker extraction helper                                                                                                             | Manual                                                                      | Service-role bearer                                                                       | 16               | 15/08/2026                                        |

Reference copies (MD5 of `index.ts`):

- `blog-aggregate/index.ts` `5928d11a0ff8364567e517567d154231` (entry point only; the deployed bundle also carries its own `_shared/blog/sources.ts`)
- `provider-test-image-sync/index.ts` `4713b40c9b2533b5e315891621e58278`
- `landing-signup/index.ts` `9b784ac06f58d1e8bd288d72894d252b` (deployed version 7 on 17/12/2026: the shared hourly email cap plus the first-name rule; the 16/12/2026 copy `0a19d6b3e6023ab6b8e19762e23a79e4` and version 4 `244fb91eeee9c441163506c3338f34a9` are in git history)

- `mhc-edge-sync/index.ts` `470ad942d0d9c8a0172ae9a2a74c5da3`

`landing-signup` has no entry in `supabase/config.toml`. A `[functions.*]` entry with no source folder makes every Supabase Preview fail with "failed to bundle function", so the entry added on 29/11/2026 was removed the same day. The deployed function keeps `verify_jwt = false`; that setting is held by the deployment, not by this file. Add the entry back only in the same change that adds `supabase/functions/landing-signup/`.

There is no copy of `mhc-biomarker-extract`. `mhc-edge-sync` imports the repository's `_shared/errors.ts`, `_shared/mhc-auth.ts`, `_shared/provider-upsert.ts` and `_shared/scrape/edge-source.ts`. No `supabase/functions/mhc-edge-sync` folder is added; this reference is not an automatic deployment entry point.

Owner-applied migration `20261127213546_mhc_edge_price_sync_schedule.sql` is copied unchanged (MD5 `b71324f554199b745ddbc78241784026`), not executed. It schedules `mhc-edge` with header auth and adds `sports-blood-tests` to `mhc_price_sync_jobs`. The Deno parser copy has MD5 `30d01aa5efab401e8b697edc02bb9993`; `src/lib/edge-source-parity.test.ts` guards its import-only difference from the app parser.

### Changes on 27/11/2026 (platform screening)

- `blog-aggregate`: one entity decoder shared with the site, EDGE (`sports-blood-tests`) edge-index articles, a repair pass for stored titles and excerpts that still hold entities, and article pages fetched only for posts not yet stored with an image and summary. The backfill pass covers recent posts only, so a run no longer meets Shopify rate limits.
  - Known gaps on 29/12/2026, reported by the health check `provider_blogs`. Lola Health left Shopify: `/blogs/longevity.atom` now returns a web page, so nothing has been read since 07/12/2026. Its articles are in `https://lolahealth.com/sitemap.xml` under `/blogs/longevity/`, each with a `datePublished` in its JSON-LD. A `sitemap-og` source would work once it reads that date (never today's date or `lastmod`) and asks one page at a time, 1.5 seconds apart. London Health Company's feed is valid but has held no article since 21/12/2026.
- `provider-test-image-sync`: the sync secret moved from `?secret=` to the `x-mhc-sync-secret` header, checked by the shared `mhc-auth.ts`. A URL that carries `secret` is refused with 401.
- `landing-signup`: the rate-limit address now comes from `_shared/client-ip.ts`, which trusts only the validated edge header, not a caller-supplied forwarding list.

- `mhc-edge-sync`: replaces the retired GitHub EDGE workflow/script, which received HTTP 403 from provider pages. The owner reports HTTP 200 and a successful `scrape_runs` row at 21:36 UTC on 27/11/2026 (12 tests updated, zero errors). This task does not redeploy the function, apply SQL or change cron.

### Open point for the next `mhc-edge-sync` deployment (found 29/12/2026)

`mhc-edge-sync` reads a product's name, price, description and markers. It does not read the result time, so nothing refreshes it. The 12 listed tests carry the time the retired GitHub script last wrote (`turnaround_raw`, for example "Results within 2 working days"); migration `20261229160300` copies that phrase into `turnaround_days_text` so cards and the public listing show it.

All 12 EDGE product pages were read on 29/12/2026. Ten state what the row holds. Two rows held each other's time, and the same migration corrects them from their pages: Advanced Testosterone said 3 working days and its page says 2; RED-S (MyFORM) said 2 and its page says "Results in 3 working days" beside the price and "Results within 3-5 working days" in the list of what you get (the range is kept). The site showed both wrong times on those tests' own pages until then, which is what an unread field costs.

To keep the times current, `parseEdgeProduct` (`_shared/scrape/edge-source.ts`) has to read the time from the page and the sync has to write `turnaround_raw`, `turnaround_days_text`, `turnaround_days` and `turnaround_hours`, and the function has to be deployed again. Until then, read the 12 pages again whenever EDGE changes its range.

### Repository functions changed the same day

Deployed automatically when the Part 14 commit reached `main` (27/11/2026 21:16 UTC). Versions at that deploy: `mhc-medichecks-sync` 165, `mhc-shopify-sync` 175, `mhc-shopify-rich-sync` 172, `mhc-randox-scrape` 172, `mhc-page-scrape` 177, `mhc-lml-scrape` 166, `randox-kit-images` 90, `apify-ingest` 123, `apify-scrape-provider` 122, `ai-human-context` 254, `blood-test-analysis` 284, `hidden-gap-detector` 132.

- The `mhc-*` functions and `randox-kit-images` accept the sync secret only in the `x-mhc-sync-secret` header. A request whose URL carries `secret` gets 401, even with a correct header. The sync-secret step 3 live checks confirmed: a wrong header and `?secret=` both return 401 on all seven, and the correct header returns 200.
- `apify-ingest` checks only the `x-apify-ingest-secret` header against Vault `apify_ingest_secret` (503 when Vault is empty, 401 on a mismatch). `apify-scrape-provider` sends that secret to Apify in `headersTemplate` and never sends the service-role key.
- `ai-human-context`, `blood-test-analysis` and `hidden-gap-detector` write nothing to `health_queries` and read no `biomarker_readings` history while `PERSONAL_HEALTH_RECORDS_ENABLED` is false. `ai-human-context` and `hidden-gap-detector` share one cap of 1,000 paid AI calls across all visitors in a rolling 24 hours and answer from their own rules past it.

## Retired HTTP 410 stubs

The owner listed these for deletion from the Supabase dashboard's **Edge Functions** area. None of them was deployed any more on 29/12/2026.

- `debug-env`
- `debug-db`
- `debug-rpc`
- `debug-crux`
- `debug-models`
- `debug-openai`
- `debug-apify-token`
- `test-user-key`
- `test-embeddings`
- `test-embeddings-v2`
- `test-gemini-emb`
- `tmp-migration-export`
- `mhc-audit`
- `mhc-image-sync`
- `mhc-stock-fallback`
- `health-ai-analysis`
- `thriva-scraper`
- `mhc-thriva-scrape`
- `generate-test-descriptions`

### Changes on 16/12/2026 (penetration test)

- `landing-signup`: the reference copy now caps confirmation emails at 60 an hour across all callers through `_shared/rate-limit.ts` (`outboundEmailAllowed`, counter `landing-signup-email-global` in `public.rate_limit_hit`). Above the cap the signup is still stored, the email is skipped and a warning is logged. The function has no folder under `supabase/functions`, so it cannot be deployed from the repository; it was deployed by the owner as version 7 on 17/12/2026 together with `_shared/rate-limit.ts` and `_shared/client-ip.ts`.

### Changes on 17/12/2026 (first-name rule)

- `landing-signup`: deployed version 7. The confirmation email greets the visitor by name and goes to a caller-supplied address, so the name can no longer carry a message. `firstNameOrNull` accepts only words of letters in any language, each word joining parts with one hyphen or apostrophe, at most three words and 30 characters; digits, dots, `@`, slashes and other symbols are rejected, so a name cannot hold a web address, email address or phone number. A rejected name returns 400 with "Please enter your first name using letters only." The reference copy `docs/edge-functions-outside-repo/landing-signup/index.ts` matches the deployed source (MD5 `9b784ac06f58d1e8bd288d72894d252b`).
