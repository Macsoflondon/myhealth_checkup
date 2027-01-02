# Edge functions outside the repository

Inventory supplied by the site owner on 22/11/2026. Absence from this repository does not mean a function is inactive. Do not replace or retire a live function on that assumption.

## Live, not yet in the repository

Inventory reconciled with owner-supplied deployment evidence on 27/11/2026. Updated 30/12/2026: `blog-aggregate` and `mhc-edge-sync` moved into the repository (see below). The other three functions are deployed straight from the Supabase dashboard or CLI, not from this repository, so a push to `main` does not redeploy them. Their source is kept as reference copies under `docs/edge-functions-outside-repo/`, byte for byte as deployed. ESLint ignores that folder so the copies stay identical to what runs.

| Function                   | Purpose                                                                                                                                 | Invocation  | Authentication                                                                            | Deployed version | Last deployed        |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------- | ---------------- | -------------------- |
| `provider-test-image-sync` | Copies provider product images into the `provider-test-images` bucket and links them on `provider_tests` (modes `pair`, `rehost`, `og`) | Manual      | `x-mhc-sync-secret` header against Vault `mhc_sync_secret`, through `_shared/mhc-auth.ts` | 8                | 27/11/2026 21:01 UTC |
| `landing-signup`           | Public signup form and confirmation email; writes `landing_signups`                                                                     | Public form | Anonymous; `verify_jwt = false`; per-address rate limit                                   | 7                | 17/12/2026           |
| `mhc-biomarker-extract`    | Biomarker extraction helper                                                                                                             | Manual      | Service-role bearer                                                                       | 18               | 15/08/2026           |

Reference copies (MD5 of `index.ts`):

- `provider-test-image-sync/index.ts` `4713b40c9b2533b5e315891621e58278`
- `landing-signup/index.ts` `9b784ac06f58d1e8bd288d72894d252b` (deployed version 7 on 17/12/2026: the shared hourly email cap plus the first-name rule; the 16/12/2026 copy `0a19d6b3e6023ab6b8e19762e23a79e4` and version 4 `244fb91eeee9c441163506c3338f34a9` are in git history)

`landing-signup` has no entry in `supabase/config.toml`. A `[functions.*]` entry with no source folder makes every Supabase Preview fail with "failed to bundle function", so the entry added on 29/11/2026 was removed the same day. The deployed function keeps `verify_jwt = false`; that setting is held by the deployment, not by this file. Add the entry back only in the same change that adds `supabase/functions/landing-signup/`.

- `mhc-biomarker-extract/index.ts` `b00faac15cb7b2fca7355c5b2bfe1d42` (deployed version 18, read on 31/12/2026)

`mhc-biomarker-extract` calls no AI service. It reads provider pages through Firecrawl and fills an empty `provider_tests.biomarkers_list` from their markup. No cron job, database function or code in this repository calls it, and `edge_function_logs` holds no call.

Owner-applied migration `20261127213546_mhc_edge_price_sync_schedule.sql` is copied unchanged (MD5 `b71324f554199b745ddbc78241784026`), not executed. It schedules `mhc-edge` with header auth and adds `sports-blood-tests` to `mhc_price_sync_jobs`. `src/lib/edge-source-parity.test.ts` keeps the Deno parser the same as the app parser apart from its import.

### Changes on 27/11/2026 (platform screening)

- `blog-aggregate`: one entity decoder shared with the site, EDGE (`sports-blood-tests`) edge-index articles, a repair pass for stored titles and excerpts that still hold entities, and article pages fetched only for posts not yet stored with an image and summary. The backfill pass covers recent posts only, so a run no longer meets Shopify rate limits.
- `provider-test-image-sync`: the sync secret moved from `?secret=` to the `x-mhc-sync-secret` header, checked by the shared `mhc-auth.ts`. A URL that carries `secret` is refused with 401.
- `landing-signup`: the rate-limit address now comes from `_shared/client-ip.ts`, which trusts only the validated edge header, not a caller-supplied forwarding list.

- `mhc-edge-sync`: replaces the retired GitHub EDGE workflow/script, which received HTTP 403 from provider pages. The owner reports HTTP 200 and a successful `scrape_runs` row at 21:36 UTC on 27/11/2026 (12 tests updated, zero errors). This task does not redeploy the function, apply SQL or change cron.

### Repository functions changed the same day

Deployed automatically when the Part 14 commit reached `main` (27/11/2026 21:16 UTC). Versions at that deploy: `mhc-medichecks-sync` 165, `mhc-shopify-sync` 175, `mhc-shopify-rich-sync` 172, `mhc-randox-scrape` 172, `mhc-page-scrape` 177, `mhc-lml-scrape` 166, `randox-kit-images` 90, `apify-ingest` 123, `apify-scrape-provider` 122, `ai-human-context` 254, `blood-test-analysis` 284, `hidden-gap-detector` 132.

- The `mhc-*` functions and `randox-kit-images` accept the sync secret only in the `x-mhc-sync-secret` header. A request whose URL carries `secret` gets 401, even with a correct header. The sync-secret step 3 live checks confirmed: a wrong header and `?secret=` both return 401 on all seven, and the correct header returns 200.
- `apify-ingest` checks only the `x-apify-ingest-secret` header against Vault `apify_ingest_secret` (503 when Vault is empty, 401 on a mismatch). `apify-scrape-provider` sends that secret to Apify in `headersTemplate` and never sends the service-role key.
- `ai-human-context`, `blood-test-analysis` and `hidden-gap-detector` write nothing to `health_queries` and read no `biomarker_readings` history while `PERSONAL_HEALTH_RECORDS_ENABLED` is false. `ai-human-context` and `hidden-gap-detector` share one cap of 1,000 paid AI calls across all visitors in a rolling 24 hours and answer from their own rules past it.

## Moved into the repository on 30/12/2026

`blog-aggregate` and `mhc-edge-sync` now live in `supabase/functions/` with an entry in `supabase/config.toml` (`verify_jwt = false`, as deployed). A merge to `main` deploys them like every other function. Do not deploy them by hand again.

What ran on production on 30/12/2026 was read with the read-only `get_edge_function` tool and compared with the reference copies:

| Function         | Deployed version | Entry point against the reference copy             | Bundled `_shared` files against the repository                                                                                                                                                                                                                          |
| ---------------- | ---------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `blog-aggregate` | 14               | Identical (MD5 `5928d11a0ff8364567e517567d154231`) | `blog/sources.ts`, `edge-articles.ts` and `entity-repair.ts` identical. `decode-entities.ts` differs in spelling only (characters written out instead of escapes). The bundle carried its own `deno.json` (`nodeModulesDir: auto`), which the shared one replaces.      |
| `mhc-edge-sync`  | 3                | Identical (MD5 `470ad942d0d9c8a0172ae9a2a74c5da3`) | `errors.ts`, `provider-upsert.ts` and `scrape/edge-source.ts` identical. `scrape/html.ts` lacked `decodeProviderText`, which this function does not use. `mhc-auth.ts` named a secret in the URL `secret_in_url` where the repository says `mismatch`: both answer 401. |

Changed on top of the deployed source:

- `blog-aggregate` reads Lola Health's articles from `https://lolahealth.com/sitemap.xml` (`/blogs/longevity/`). Lola left Shopify on 07/12/2026 and its old feed address answers with a web page. One page is read at a time, 1.5 seconds apart, at most 30 a run and for at most 90 seconds: new articles first, then a share of the stored ones that moves on each day, so all 128 are read within a week. An article is stored only with the publication date its own page states, never the sitemap's `lastmod` and never today's date. The brand logo Lola uses as every article's sharing picture is not stored as a picture.
- `blog-aggregate` reads a second London Health Company feed, `/blogs/health-medical-information.atom`. That provider has published there since 21/12/2026, and its first blog's feed, `/blogs/news.atom`, is valid and empty.
- `blog-aggregate` stamps `last_seen_at` on every stored article a provider's feed, sitemap or index still lists, read that day or not. The site shows only articles listed in the last 7 days (`src/lib/blog/listed-articles.ts`). Nothing is deleted.
- `mhc-edge-sync` reads the result time a product page states and writes `turnaround_raw`, `turnaround_days_text`, `turnaround_days`, `turnaround_hours`, `turnaround_unit` and `turnaround_not_stated`. The page states it in the list of what you get and beside the price. When the two differ the later one counts (RED-S says 3 beside the price and 3-5 in the list). The cards of other products and the shared FAQ answer are not read. A page that states no time leaves the stored one.
- Both read a response up to 20 MB, and every request has a time limit.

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
