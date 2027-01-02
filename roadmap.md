# Roadmap

## 2 January: regulatory review of the policy pages

- [x] Privacy, cookies, terms, fair trading, medical review, accessibility, complaints, contact, trust, FAQs, homepage, emails, llms.txt and the assistant rewritten or corrected from the code and the live settings. Guard tests in `policy-pages.test.tsx`, `ai-consent.test.tsx` and `optional-storage-consent.test.ts`.
- [x] Every AI tool asks for explicit consent before it sends anything. Page speed, clicks and the detected language are no longer stored or measured before a choice.
- [ ] Owner: the cookie banner does not appear on the live site. Cookiebot answers that the domain is not authorised. Add the domain, or check the account, in Cookiebot.
- [ ] Owner: 1,560 of the 1,583 public biomarker entries record "AI research pipeline" as the reviewer and 23 "editorial". None names the clinical reviewer. Decide what their "Last reviewed" date may say.
- [ ] Owner: retention periods for accounts, email sign-ups, messages, test finder steps and AI request records; transfer safeguards; adults-only rule; who hosts the support inbox.
- [ ] Owner: publish.

## 2 January: provider link labels

- [x] Sponsored rel tokens follow the same referral settings as commission wording on both educational Book boxes and all provider-link surfaces. Preserve URLs, tracking parameters and security tokens. Extended guard tests, 2,568 unit tests, type check, production build and preview checks pass; no publication or database change.

## 2 January: statements match the product

- [x] How we rank, provider titles, policies, llms.txt and the assistant say only what the lists, ratings and syncs do. Sort options and defaults come from `src/lib/listing-order.ts`; guard tests cover the page, the controls and the provider tags.
- [ ] Owner: confirm the claims only he can attest, and whether the featured partner pays for its homepage section.
- [ ] Owner: publish.

## 31 December security scan: selected findings

- [x] Guest use of the paid AI test finder reviewed: owner's decision, with the per-address limits and the shared 1,000-a-day ceiling confirmed in code.
- [x] Owner approved `docs/access-rules-review-2026-12-31.sql` as one new migration; prepared `20261231171300` for the GitHub integration with executable SQL unchanged and `scripts/sql-tests/run-public-reads.sh` pointed at the final file.
- [x] `20261231171300` is on live: both policies checked in the database and as a signed-out visitor; the two Security findings are marked fixed.
- [x] Owner confirmed publish of `cf4a580b6` and approved `docs/access-rules-review-2026-12-31-scores.sql` as one new migration; prepared `20270102114100` for the GitHub integration with executable SQL and rollback unchanged and `scripts/sql-tests/run-public-score-columns.sh` pointed at the final file.
- [ ] After `20270102114100` reaches live: verify column permissions on `provider_tests` and policies on `provider_biomarker_products` as a signed-out visitor.
- [x] Provider ratings: owner decided on 02/01/2027 that there will be no Trustpilot key. Replaced with the score each provider states on its own website.
- [x] Owner confirmed publish and approved `docs/access-rules-review-2027-01-02-provider-stated-ratings.sql` as one new migration; prepared `20270102125200` for the GitHub integration with executable SQL and rollback unchanged and `scripts/sql-tests/run-provider-stated-ratings.sh` pointed at the final file.
- [x] `20270102125200` is on live: signed-out reads checked, and the 12:54 UTC run on 02/01/2027 stored all four scores.
- [x] Ratings are read on every run instead of once a day; text, comments and tests updated.
- [x] Owner deployed `refresh-trustpilot-ratings` (version 195) and approved the 6 hour schedule; prepared `20270102131122` for the GitHub integration with executable SQL and rollback unchanged.
- [ ] After `20270102131122` reaches live: check the schedule, publish the site, then confirm the first :52 run moves `checked_at` for all four providers.

## 31 December category toolbar

- [x] Fix desktop category keyboard entry, arrow movement, forward/reverse Tab and Escape. Every category checked on homepage, comparison and legacy privacy header at 1024/1280/1771px, including Enter destinations; More and phone drawer regressions passed. All 2,655 unit tests pass; changed-file lint and compilation clean. Open panels intentionally overlap page content; native Safari and screen-reader testing remain unverified.

- [x] Fix desktop overflow with readable wrapping; Home tests and More remain visible at 1024/1280/1536/1771/1920px on homepage and comparison page.
- [x] Phone subcategory and Close controls measure at least 44px; additional navigation labels wrap; menu and backdrop paint above the assistant and sticky header. Verified at 375/390px, including focus containment and sticky focus return.
- [x] Independent subagent reviewed the earlier layout approach and final diff; repeated browser checks and changed-file lint passed. Desktop category keyboard-menu behaviour subsequently fixed and verified above.

- [x] Add a non-clickable Compare label and directional arrow before Most popular; restore More after Home tests using existing navigation sections.
- [x] Verify homepage and comparison page at 1280/1771px, keyboard opening and Escape focus return, and unchanged phone menu at 375px. Four toolbar destination tests and changed-file lint pass; automatic compilation is clean.
- Verification limitation: the existing JavaScript smoke suite cannot launch its missing Chromium binary; Python Chromium checks passed. DOM sanity flagged existing comparison-card clipping on phones, outside this toolbar change.

## 30 December security scan: selected findings

- [x] A suspended or deleted owner's health-record links are refused before any record is read (`fhir-export`, shared rule in `_shared/account-status.ts`).
- [x] An admin recovery token works only while the admin who issued it is still an active admin (`admin-recovery`).
- [ ] After deploy: confirm both functions run the new version.

## 29 December AI features on Claude

- [x] Every OpenAI call, package and prompt replaced with Claude through one shared client (`supabase/functions/_shared/claude.ts`, `claude-stream.ts`). A guard test fails if OpenAI returns.
- [x] Test finder and hidden gap detector on Claude Haiku 5.5, with a rule-based answer ready inside about 8 seconds. The gap detector needs no account.
- [x] Site assistant, test mapper and Command centre briefing on Claude Sonnet 5.6. The mapper writes only what an admin confirms. A briefing is written only on a button press.
- [x] Tests are compared on the price with the sample taken. Privacy page and notices name each AI service.
- [ ] Lead: after deploy, make one live request for each feature.
- [ ] Owner: close the OpenAI account and delete `OPENAI_API_KEY` and `Open_AI_API_KEY` from the Supabase function secrets.
- [ ] Owner decision: blood test analysis and page translation still use Google Gemini.

## 29 December security scan: selected findings

- [x] `fhir-export` deployed: the server sets and signs the 7-day export expiry, a grant is revoked once, and the access count adds up.
- [x] Owner approved `docs/access-rules-review-2026-12-29.sql` as one new migration; prepared `20261229092700` for the GitHub integration, with executable SQL unchanged and tests pointed at the final file. All 17 SQL scenarios and 1,613 unit tests passed, plus secrets, grants and local migration inventory checks.
- [x] `20261229092700` verified on live on 29/12/2026 (539 versions, matching the repo): rules, functions, trigger and privileges match the approved file. The three selected grouped Security issues are marked fixed.

## 28 December security scan: access rules

- [x] Health-record sharing links carry a server-signed expiry (`fhir-export/share-token.ts`), so editing the grant row cannot extend one past 90 days.
- [x] Applied `docs/access-rules-review-2026-12-28.sql` (suspended admins, retired catalogue rows) as migration 20261228092720 with the owner's one-off approval; checked live. Tests: `scripts/sql-tests/run-access-rules.sh`.
- [x] `admin-recovery`, `scraper-health-check` and `scrape-popular-tests` refuse suspended admins (`_shared/admin-access.ts`); the two scraper functions also require two-step sign-in.
- [x] Owner accepted that product photos of retired tests stay public in the image bucket.

## 20 December idle home page speed

- [x] Measured the idle visit on production and from real-visitor data; details in `docs/idle-home-speed-2026-12-20.md`.
- [x] Edge page cache for signed-out public pages in `src/server.ts`, with script hashes replacing the nonce on stored pages; Server-Timing and `x-mhc-cache` on every response.
- [x] Tests: 13 unit tests, plus browser checks on `/`, `/tests/cancer` and `/wellness` against the production build in the hosting runtime.
- [ ] Owner: publish, then confirm `x-mhc-cache: HIT` on the second request to `/`. If it stays MISS, the hosting cache is unavailable: use the fallback in the doc.
- [ ] Owner decision: optional keep-warm job (SQL in the doc, not applied).

## 16 December Crux Control fixes, part 4

- [x] Parity files written for 14 changes from 14 and 16 Dec 2026 (versions 20261214032636 to 20261216113933, excluding those already in 20261214040000 and 20261214050000).
- [x] `ai-test-mapper` deployed (type errors fixed first; no admin session here, so the key message is unchecked in the page).
- [x] Lola collection fees: the page sync sets fee type, amount and draw costs from collection variants; the total follows the comparison's rule. `mhc-shopify-sync` deployed and one authorised sync run.
- [x] `docs/duplicate-masters-review.sql` written, not executed. `promote-provider-tests` fixed in code, NOT deployed: deploy it before the owner applies the SQL.
- [x] SOC watch side panel moves under the signal queue when its area is narrower than 1280px. Needs a site publish.
- [ ] Owner decision: Lola single-option pages (add-ons) state no collection options, so their fee type stays unset.

## 12 December selected price-sync security finding

- [x] Confirm the live status function checks the admin role but not completed two-step sign-in; anonymous execution is already denied.
- [x] Prepare docs/price-sync-status-mfa-review.sql with a fail-closed admin and AAL2 guard, unchanged aggregation and acceptance checks.
- [x] Applied 12/12/2026 as migration 20261212060926. Note: public.has_role already required AAL2 for the admin role, so the live gap was not exploitable; the explicit guard is defence in depth.

## 12 December security review

- [x] Retired `send-test-notification`: it now answers HTTP 410, with the email code removed and its tests rewritten.
- [x] Fixed `indexnow-submit` and the Crux Control "IndexNow resubmit" button: apex host and key location, auth before body validation, and the live sitemap submitted in batches when no URLs are sent.
- [x] 404 logging: the not-found page logs once, for the path that failed, never for the route being navigated to.

Part 2 (12/12/2026), all deployed and checked live:

- [x] Both MCP servers read the public key as `SUPABASE_PUBLISHABLE_KEY ?? SUPABASE_ANON_KEY` and throw a clear error if neither is set; `mcp` and `mcp-public` regenerated from source and redeployed. Live: all seven public tools (search_tests, get_test, list_providers, list_categories, get_provider, compare_tests, find_tests_by_biomarker) answered 200 with data and no isError; `mcp` without a token answers 401.
- [x] `public-api` (120/min) and `mcp-public` (60/min) use the shared `public.rate_limit_hit` counter, keyed by an HMAC-SHA-256 of the trusted IP; they fail open with a warning if the counter errors, and OPTIONS is exempt. Live: 140 parallel requests to public-api/categories gave 120 x 200 and 20 x 429 (Retry-After 32), then 200 after the window reset; 90 parallel requests to mcp-public gave 60 x 200 and 30 x 429 (Retry-After 55), then 200. Stored keys are 64-character hex.
- [x] `gsc-resubmit-sitemap` targets the apex site and sitemap; redeployed. Not run live (needs an admin or cron call).
- [x] `submit-complaint` sends the internal notification once; redeployed. Not run live (it would send a real email).
- [x] Migration parity file `20261212061707_rate_limit_hit_shared_counter.sql` added, not executed.

Part 3 (12/12/2026):

- [x] Homepage assistant (`/api/public/assistant`) uses the shared `public.rate_limit_hit` counter (endpoint `site-assistant`, 10 per 60 seconds, IP HMAC) before any body parsing, and fails closed with 503 "The assistant is busy. Please try again shortly." The in-memory `createRateLimiter` is removed. The archived homepage test explainer was served by no route, so its code was deleted. Ready, takes effect when the site is next published.
- [x] `docs/CYBER_ESSENTIALS.md` corrected to the live platform (headers as served, v3.3, MFA on every cloud service, 14-day patch SLA, new Gap rows for admin accounts, self-registration and email authentication).
- [x] `ai-human-context` now keys its per-minute and daily per-IP rate-limit rows by an HMAC-SHA-256 of the trusted IP ("unknown" without one); the global `all-visitors` row is unchanged. Redeployed 12/12/2026. Live: one call answered 200 and wrote `ai-human-context` and `ai-human-context-daily` rows with 64-character hex keys; no `ip:` rows remain.
- [x] Rate-limit clean-up fix (applied in production by the owner as migration `20261212063143`): the hourly job deleted every `api_rate_limits` row after one hour, so the AI test finder's 24-hour caps reset hourly. Rows for endpoints ending in `-daily` are now kept for 25 hours, the rest for one hour. Parity file added, not executed.

Part 5 (12/12/2026), after the owner switched off public sign-up and the GitHub provider:

- [x] `src/pages/Auth.tsx` reads `GET /auth/v1/settings` once per page load (`src/lib/auth-settings.ts`, 5 second timeout) and offers sign-up or Google only when the server allows them; otherwise it shows sign-in only with "Accounts are by invitation only." A `signup_disabled` answer shows a plain message and returns to sign-in. Title and descriptions now say "Sign in". Note: the `/auth` route still redirects to `/admin/login` (8 December launch decision), so this page is not served until that redirect is lifted.
- [x] `check-leaked-password-protection` probes through `auth.admin.createUser` instead of public sign-up, which `signup_disabled` now blocks. "enabled" needs a `weak_password` error whose reasons include "pwned"; a created probe user is deleted at once and a failed delete is reported with its id. Redeployed. Live: without a session it answers 401; the admin path needs a two-step admin session, so press the check in Crux Control to confirm.
- [x] `docs/CYBER_ESSENTIALS.md`: self-registration Gap closed (verified by `GET /auth/v1/settings`: `disable_signup` true, email provider only), verified password policy recorded.
- [ ] Owner items in Supabase Auth: CAPTCHA is off; manual identity linking is on and can go off; magic links and email OTP are on and unused (switch off only after confirming password reset still works).

## 8 December launch and private sign-in

- [x] Remove header/menu account access, public sitemap account entries and active guest sign-in prompts; /auth redirects to admin login and original account code is retained.
- [x] Put admin sign-in beneath Follow us, followed by a separate medical disclosure region.
- [x] Verify navigation, footer and redirects at 375/768/1280px, and all nine general kit images at 375/1280px; 1,404 unit tests and changed-file lint pass.
- [x] Confirm live profile/order MFA policies now exist and clear obsolete findings; the support account is a verified admin with a verified MFA factor.
- [ ] Owner-only access awaits Claude reviewing/applying docs/launch-owner-admin-access.sql and verifying the Auth configuration; one other admin currently remains. The migration-history folder refused an unapplied draft; no database changes made here.
- [ ] Publication waits on requested owner-only access and full launch acceptance. The first publish was refused before the obsolete finding was cleared; full-project lint still has 1,576 errors and 48 warnings, while typecheck passed.

## 29 November Stage 2 activation request

- [x] Inspect live ownership policies, consent fields and the disabled database gate; correct the earlier unverified launch-readiness claims.
- [x] Prepare an unapplied SQL review draft outside the managed migrations directory, preserving the existing Stage 1 triggers and storage gates.
- [x] Six existing Stage 1 gate regressions passed; diff checks and automatic compilation passed. Draft SQL has not been executed or acceptance-tested.
- [ ] Activation is blocked on Claude applying a reviewed migration, verified governance sign-off, versioned consent capture/enforcement, and two-member access/upload/score verification; application flags remain disabled. No publication or database changes.

## 29 November top category carousel

- [x] Move the existing category ticker into the shared brand bar, including its sticky header, without duplicating the homepage ticker.
- [x] Verified animated ticker, sticky visibility and menu access on homepage, comparison, heart category, cookies and Clinilabs profile at 375/390/1280px; no overflow or page errors. All 1,376 unit tests, changed-file lint and automatic compilation passed. JS smoke runner cannot launch its missing Chromium binary; Python browser checks passed. No publication or database changes.

## 27 November screening, part 16

- [x] Removed strict-dynamic from script-src only; nonce, sources, Cookiebot nonce, private HTML caching and all other directives preserved.
- [x] 1,369 unit tests, changed-file lint and automatic compilation passed. Four browser routes returned 200 with zero CSP/page errors; filtering and nonce-free same-origin script execution verified. No publication/migrations. Separate production build unavailable because manual builds are prohibited; details in docs/SCREENING_PART_16.md.

## 27 November sync-secret transition, step 3

- [x] Existing header-only auth/comments/callers/SQL assertions verified; query-only requests return mismatch and any URL secret remains refused. No Apify, cron or production database definition changes.
- [x] 1,368 unit, nine auth Deno, seven scraper Deno and 45 isolated SQL scenarios passed; changed-code lint and automatic compilation passed. Seven functions deployed together; 28 live auth checks passed, and direct manual Clinilabs sync returned 200 with a persisted success row (139 updated). Full Deno run: 212 passed, five unrelated live-auth expectation failures; details in docs/SYNC_SECRET_STEP_3.md.
- [ ] Real admin manual queue verification blocked by unavailable admin MFA session; direct manual sync and isolated queue tests passed. Post-deploy scheduled run verification waits for the 28/11/2026 00:00–00:34 UTC cycle; no work runs after this turn ends.

## 27 November screening, part 17 (completes part 15)

- [x] Owner deployed mhc-edge-sync v1 and applied 20261127213546; reported 21:36 UTC success (12 updated, zero errors). No deployment, database or cron changes in this task.
- [x] Copy supplied applied migration, shared Deno parser and outside-repo entry point byte for byte; remove retired GitHub workflow/script and correct documentation.
- [x] Three supplied MD5s match; app/Deno source and behaviour parity pass; 1,376 unit tests, parser typecheck and changed-code lint pass. Automatic compilation reports build OK. Full configured Deno suite: 212 passed, five existing live-auth expectation failures (quiz-recommendations and security-alert-notify), unchanged from step 3; no access controls weakened. Commit the repository handoff.
- [ ] Separate production-build verification is blocked by the sandbox prohibition on manual builds. Full Deno-green acceptance is blocked by unrelated deployed-endpoint tests that expect anonymous/public-key requests to be accepted but receive 401; see docs/SCREENING_PART_17.md.

## 27 November screening, part 14

- [x] Add matching site and Edge stage 1 constants; gate account health-record features while preserving View/Delete for existing records and keeping stage 2 code.
- [x] Stop health-query writes/history reads in RecommendationEngine, BloodTestAnalysisPage and the three named Edge functions; deploy those functions.
- [x] Add the fixed rolling 24-hour global paid-AI ceiling with keyword-scoring fallback and a once-per-window warning.
- [x] Correct public, FAQ, privacy and account storage/tracking copy without dates or NHS integration claims.
- [x] Add focused dashboard, stage-gate and global-ceiling tests; 1,368 unit tests, 21 deployed-function Deno tests and changed-file lint pass. Public browser checks show no history/save prompts or page errors; automatic build is OK. Signed-in browser verification is unavailable for the user-managed backend; component tests cover existing-file View/Delete. Commit without publishing or migrations.

## 22 November screening, part 9

- [x] Verify own-domain Shopify product handles against one complete paginated live catalogue per store; retain per-page checks elsewhere, provider pools, 429 handling and the time budget.
- [x] Preserve incomplete-catalogue state and log provider methods. 16 Deno / 1,355 unit tests and lint/automatic compilation pass. Deployed v198; final scheduled-auth check returned 202 in 788ms, then completed all 748 links in 156.1s: 748 OK, zero broken/rate-limited/inconclusive/not-reached. Fixed Unicode-handle mismatch found during initial live check and acknowledged only its temporary false alert. Per-provider counts in docs/SCREENING_PART_9.md.
- [x] Saved tested changes without publishing, migrations or cron changes.

## 22 November screening, part 8

- [x] Return 202 and retain link verification with EdgeRuntime.waitUntil.
- [x] Prioritise never/oldest-checked URLs and stop starting work after 330 seconds, retaining provider pools, Lola and 429/redirect handling.
- [x] Deployed v195; 10 Deno and 1,355 platform tests, changed-file lint and automatic compilation pass. Live scheduled-auth path returned 202 in 701ms; background log finalised partial after 330.25s: 748 URLs, 728 checked, 301 OK, 0 broken, 427 rate-limited, 20 not reached. Counts reconcile; provider rate limits remain unchanged. Details in docs/SCREENING_PART_8.md; no publishing, migrations or cron changes.

## 22 November screening, part 7

- [x] Parse Medical Diagnosis WooCommerce prices; reject unpriced/non-product pages without refreshing fields.
- [x] Union sitemap matches, active stored URLs and recent automatic delist URLs before five-way batching; preserve manual delists.
- [x] All four rules and coverage tested: 10 Deno / 1,355 platform tests, changed-file lint and automatic compilation pass. Deployed v167; five live dry batches attempted 154 paths without catalogue writes. Correct £156/£188/£72 samples and ALEX3 £331 source verified; unpriced Sputum excluded. See docs/SCREENING_PART_7.md; no publishing, migrations or cron changes.
- [ ] Scheduled price correction and ALEX3 persistence await 12:16–12:28 UTC jobs; four provider 429 responses and one other unreadable listing were recorded during dry checks.

## Public header and ferritin guide

- [x] Match inner-page brand sizing and slogan to the homepage; retain the mobile hamburger and sticky bar.
- [x] Add the desktop category toolbar beneath inner-page branding without duplicating the homepage toolbar.
- [x] Replace the ferritin-versus-iron navy heading box with the standard white heading area.
- [x] Verified homepage, compare and guide at 375/768/1280/1689px: slogan visible, one desktop toolbar, no overflow or page errors; category link opens popular tests. Typography regression and changed-file lint pass; automatic compilation clean. Committed without publishing.

## 22 November screening, part 6

- [x] Slim compare, search, recommended, panel and category projections; rendered-card/table details and base-ID deduplication preserve prose/markers. Public server evidence preserves subcategory matching, add-on classification and missing-count fallback.
- [x] Hosted 364 WebPs for 182 mapped kits; 53,547,689 original bytes versus 799,590 at 320px or 1,726,920 at 640px; original maps retained.
- [x] Category Unsplash candidates 480/800/1200px at q=70; hero network trace shows only the AVIF still.
- [x] Preview transfer measurement, 375/1280px route/modal checks, 1,355 unit tests, changed-file lint and automatic compilation passed. Details in docs/SCREENING_PART_6.md; no publication or database changes.
- [ ] Production artefact verification depends on harness compilation; manual production builds are prohibited.
- [ ] JavaScript Playwright smoke suite could not launch its missing Chromium version; Python Chromium route checks passed instead.

## 22 November screening, part 5

- [x] Shared complete entity decoding, parity tests, app aggregation/public article read and bounded repair/EDGE article helpers implemented. Deno tests and prepared entry-point handoff pass.
- [ ] Restore and deploy blog-aggregate — sandbox refused adding the missing function entry point. Updated standalone source is prepared; daily production EDGE handling and stored-row repair remain unapplied. Documentation accurately retains outside-repository status.
- [x] Responsive Shopify images and build-generated 480/768px illustrative variants implemented; exact dimensions verified for all ten variants, mobile images/fallbacks render and retain lazy/async/dimensions.
- [x] Showcase prose removed from pool projection and read from prefetched details. SSR article text unchanged (15,842 characters); homepage HTML 536,766 → 518,987 bytes. Animation-owned attribute race removed; final browser run has zero hydration warnings or page errors.
- [x] Three blog breadcrumb trails measured 24px link heights with unchanged 14px text; mobile screenshots inspected.
- [x] Final 1,348 unit tests, 28 type-checked Deno tests, changed-file lint, lockfile check and automatic compilation passed. No publishing, migrations or cron changes; details in docs/SCREENING_PART_5.md.
- [ ] Production build/artefact verification — manual builds are prohibited by the sandbox workflow; build-hook image tests and automatic compilation are verified, not a production artefact.

## 22 November security screening, part 4

- [x] Replace forwarded-address reads with validated Cloudflare/gateway helpers and repository guard tests; two additional sibling functions and existing nullable-helper consumers covered.
- [ ] Restore landing-signup and deploy its address fix — blocked by the sandbox's explicit prohibition on adding absent Edge-function source. Upload SHA-256 matches; existing verify_jwt=false setting recorded, production signup unchanged.
- [x] Correct blog aggregation documentation and inventory out-of-repository functions, including the still-blocked landing-signup restoration.
- [x] 1,315 unit tests, 35 targeted Deno tests, 15 live public API checks and eight retried legacy live tests passed; 14 deployed versions verified from invocation logs. Automatic compilation clean. Lint run: one pre-existing intentional control-regex finding plus existing generated MCP formatting/no-var findings remain. Details in docs/SECURITY_SCREENING_PART_4.md. No publishing, migrations or cron changes.

## Medical Diagnosis batch coverage follow-up

- [x] Partition stable matched paths into five dynamic slices using the existing offset/limit batch positions; preserve urls_only and report batch_index, batch_count and slice_size.
- [x] Exact coverage tests for 150, 151 and 180 URLs pass (15 Deno tests plus 3 targeted URL tests); automatic compilation clean. Deployed mhc-page-scrape v159 confirmed in logs. All five live URL-only calls return 200 with 152 matched URLs and slice_size=31: batch lengths are 31/31/31/31/28, covering all 152. No cron, migration or catalogue price updates; site not published.

## 22 November backend screening

- [x] Remove password verification from auth-throttle; strict 254-character email, check/failure schema and 2KB streaming body cap. Client never sends passwords to the throttle. Live check 200, password field 400; mocked bucket isolation/429 tested.
- [x] Detect homepage/non-product redirects and prefer stable URLs in both scrapers. Deployed versions: auth-throttle 171, scrape-and-verify 188, mhc-shopify-rich-sync 154, mhc-page-scrape 156, confirmed by edge logs. Dry runs: London Health Company 14/14 matches, Goodbody 58/58, Medical Diagnosis 152 matched URLs, 2/2 sampled pages; written=0. No hand-edited prices or migrations executed.
- [x] Copy all six already-applied migration files byte for byte; all supplied MD5s match.
- [x] Upgrade typescript-eslint and its packages to first patched 8.73.0; replace vulnerable minimatch override with 11.0.1+, reconcile both lockfiles. Standard npm ci and stale-copy check pass; npm audit reports zero advisories; existing production package versions unchanged.
- [x] Remove six inline-colour substring selectors, move provider quote hues and light-surface section text to semantic tokens. 375/1280px homepage/providers have no page errors or horizontal overflow, quotes keep EB Garamond at full opacity without wrapper. 1,290 unit tests, 20 checked Deno tests, changed-file lint (three existing refresh warnings), SEO regression and automatic compilation passed.
- [ ] Full production build verification remains unavailable: manual builds are disabled by the sandbox workflow; automatic compilation reports build OK, not a verified production artefact.
- [x] Medical Diagnosis coverage fixed in function v159: existing offsets identify five dynamic partitions rather than a 150-item capacity. No cron or migration changes required.

## 22 November performance screening

- [x] Resize public Storage/Shopify product images with contain transforms and responsive candidates, prioritise the first two listing cards, and optimise EDGE kit/logo assets; other unresizable image hosts remain unchanged.
- [x] Gate wheel/marquees/timers by viewport, visibility and reduced motion, replace two per-frame marquees with compositor animation, and batch reveal scans.
- [x] Filter compact homepage reads (677 rows / 442,894 bytes to 52 rows / 23,252 bytes for the main query; selected-row biomarker enrichment additional), hydrate prefetched homepage/listing queries once and memoise public SSR catalogue reads for five minutes. HTML cache headers unchanged: hosting support unverified.
- [x] Dynamically load non-English locales and replace five Montserrat weights with a 37,956-byte Latin variable font. Existing family name/brand paths retained.
- [x] Add shared listing loader prefetching and router hydration; local /tests/diabetes and /biomarkers CLS measured 0, not production evidence.
- [x] Run 1,287 unit tests, final 31 targeted tests, lint (no errors; existing fast-refresh warnings), SEO and automatic compilation; commit without publishing or database changes.
- [ ] Production performance, locale bundle and uploaded script verification await a local production artefact; none is available in this sandbox. Full uploaded script against preview: 44 checks, `pages with failures: 4` (home/provider decoration and kit text); subsequent corrections passed compilation but final script rerun timed out before emitting results. Homepage reveal/hydration attribute warnings and unresizable-image warnings remain. No claim of complete production verification.

## 22 November mobile accessibility screening

- [x] Fix wrapping stats, seven source-backed educational comparisons and similar-test categories; keep educational copy and use tracked catalogue product links.
- [x] Fix public text sizes, form sizes, targeted tap targets, contrast tokens/quotes, eyebrow, footer and British spelling without changing brand bars.
- [x] Verify ten public routes and nine real provider detail pages at 360/390px: no measured unintended overflow or visible text below 12px outside branding; measured fields are 16px. All 1,277 unit tests passed, final 17 focused tests passed, core lint and SEO checks passed, automatic build OK. No publishing or database changes. Fresh Lighthouse contrast scoring and native iOS focus behaviour remain unverified.

## Claude hand-off and nine-provider coverage

- [x] Consolidate all pending Claude work in docs/claude-pending-work.md, with activation prerequisites and verification gates; this is a repository hand-off, not a started Claude session.
- [x] Update current platform provider counts and coverage to nine, including EDGE; preserve source-backed catalogue data and remove the upper showcase's eight-card cap.
- [x] Verify preview changes and save the hand-off: provider directory shows nine cards with EDGE's image loaded and no horizontal overflow at 375/1280px; homepage checked at 390/1280px; 18 focused regressions and eight browser smoke tests pass, SEO/lint and automatic build clean. No database changes or publishing.

## Homepage SEO Soft 404

- [x] Prefetch and hydrate the existing live comparison query in the homepage loader, preserving the canonical, prices and comparison journey.
- [x] Verified HTTP 200 and four source-backed comparison rows without JavaScript, 375/1280px screenshots with no overflow, hydrated prices without errors, populated comparison-link destination, 63 tests, changed-file lint, SEO/structured-data checks and automatic build OK. Preview only; Google classification remains subject to publishing and recrawl.

## Medichecks kit photographs

- [x] Audit all 192 active Medichecks tests: 191 image URLs return 200, ten blocked promotional assets and one missing image.
- [x] Retrieve official photographs for all 11 affected tests; preserve the real box artwork and isolate it on white, with per-test source evidence.
- [x] Ultimate Performance photo loads in sports listing and test details at 1280/375px; screenshots checked, 32 image regressions and all 1,236 unit tests pass, changed-file lint and automatic build clean. Preview only; no database changes or publishing.

## EDGE provider updates

- [x] EDGE display maps and homepage provider labels updated; stable sports-blood-tests ID retained.
- [x] Verified all 12 fixed-product prices (£99–£130), full marker lists and verbatim descriptions; prepared exact-price migration including omitted Advanced Testosterone.
- [x] Added EDGE's 24 biomarker articles to daily aggregation; verified source publication dates and prepared article migration with no provider-icon heroes.
- [x] Prepared six-hourly workflow (00:32/06:32/12:32/18:32 UTC) using shared provider upsert, source-price parser and scrape-run logging; 37 regression tests pass.
- [ ] Activate EDGE catalogue/articles and confirm scheduled refresh/card readback — blocked on Claude reviewing/applying the onboarding + two follow-up migrations, recording the laboratory identity/accreditation evidence, and GitHub workflow activation/server-only secret. Owner confirmed CQC partner clinics on 07/11/2026. No database writes or publishing performed.

- [x] Delete the desktop/tablet category pill toolbar site-wide; the brand bar's menu drawer is now the only navigation entry point at every width, with a sticky trigger once the brand bar scrolls away. Bar absent and drawer opening at 1280/768/375 on / and /popular-tests; 1,147 tests passed, changed-file lint clean, automatic build OK. Preview only; no database changes.

- [x] Clarify the homepage comparison offer, search snippet and matching WebPage description; visible copy and SSR/social metadata browser-verified, 46 regression tests passed, changed-file lint and SEO check clean, automatic build OK. No search-performance diagnosis below 100 homepage impressions; reaches live on next publish.

- [x] Optimise blood-test comparison titles, social metadata and source-priced Product/MedicalTest, CollectionPage and breadcrumb JSON-LD; remove hidden FAQ markup and root image overrides. Six routes verified in SSR HTML and populated comparison page checked; 1,139 tests passed, final 42 SEO regressions passed, SEO validation and changed-file lint clean, automatic build OK. Preview only; no catalogue writes or publishing. Existing nine SEO warnings remain non-blocking.

- [x] Match the "Take Control of Your Health Today" panel to the test cards' turquoise border and glow, give the two live catalogue panels below it a navy outline that warms to turquoise on hover, and give all three buttons a navy border with alternate hover fills (turquoise↔pink, white→navy). Verified computed border/glow values identical to a test card at rest and hover, and at 1280/768/393px; 1,131 tests passed, changed-file lint clean, automatic build OK. Preview only; no database changes.

- [x] Audit all 446 stored provider articles: 236 missing images, 11 logo images, 2 broken URLs; shared renderer supplies local topic illustrations, category guides now use live articles, hub shows actual check date. Six feeds verified current; Randox public index has no article links in retrieved HTML, LML says no articles found. 1,131 tests passed; changed-file lint, SEO and automatic build passed; phone/desktop images verified. Full lint has pre-existing errors; smoke runner browser executable missing. No database writes.

- [x] Remove category biomarker truncation and retain confirmed zero-fee venous collection variants; 1,128 tests passed, changed-file lint clean, automatic build OK. Medichecks currently publishes 34 biomarkers, clinic £35 and home nurse £59. No catalogue writes; specific modal browser verification remains unconfirmed because the test was not found in the tried category filters.

- [x] Correct Lola add-on presentation when the stored flag contradicts explicit provider evidence; Omega listing and detail gallery verified with orange kit, all 89 provider-grid add-on buttons match orange images, homepage exclusion regression passed; 1,126 tests passed, lint has no errors and automatic build OK. Preview only; stored flags/scraper unchanged, no database changes.

- [x] Balance both homepage test showcases across all eight providers without inventing popularity; all eight providers and kit images verified, Medical Diagnosis modal opened, mobile overflow absent, 1,119 tests passed and automatic build OK. Preview only; no database changes.

- [x] Isolate assistant reply signing in CHAT_SIGNING_SECRET; reject invalid assistant history with private-safe logs and restart the chat. Live valid reply HTTP 200, edited/unsigned HTTP 400 and timestamp/endpoint/reason-only logs verified; browser storage cleared and restart message visible; 15 tests passed and automatic build OK. Not published.

- [x] Repair provider directory/profile/test navigation: canonical Randox links and alias redirects, distinct London provider matching; all eight populated profiles and test details browser-verified, 15 regression tests and changed-link lint passed, automatic build OK; no database changes or publishing.

- [x] Confirm Cloudflare Pages deployment of the current homepage and At-Home Tests page: eb26cd13 succeeded at https://f6ae8a6e.myhealthcheckup.pages.dev.
- [x] Verify stored Randox kit images in test cards and at-home listings; add the missing active comparison-table photo using TestCardImage, retaining provider logos. Verified at 375px and 1280px; 20 targeted tests and changed-file lint passed, automatic build OK; no migrations.

- [x] Align homepage section widths and rounded provider corners, tighten excess gaps, separate clinical standards text and markers, and remove the empty navy padding above Featured Partner; verified at 375px, 768px and 1351px with no horizontal overflow, order tests passed.

- [x] Replace all test-card brand pictures with source product images and a shared neutral fallback; verified sports/Clinilabs listings at 375px, without migrations.

- [x] Clarify the homepage UK private blood-test comparison offer and search snippet; preserve layout, branding and comparison links.

- [x] Make the homepage hero video clickable through to myhealthcheckup.co.uk; verified at five phone sizes and desktop.
- [ ] Update the hero e2e spec's stale wordmark/headline thresholds — the project's Playwright runner also cannot launch here (its browser build is missing libglib-2.0.so.0).

- [x] Inspect and save the two supplied replacement logos in the video reference collection.
- [x] Replace the old transparent video reference logo with the owner's chosen turquoise checkup version; preserve original files.

- [x] Correct home-kit postage allocation and verify route-specific clinic pricing without database changes or publishing.

- [x] Repair the Human Context Engine's case-sensitive secret lookup with regression tests. (Replaced on 29/12/2026 by the shared Claude client.)
- [ ] Activate and verify the Human Context Engine secret-name repair — blocked until this draft is accepted and the edge function is deployed from the main thread.
- [x] Unify the three homepage comparison tables with the approved compact layout and prevent duplicate test panels.

- [x] Delete inactive £0–£1 Medical Diagnosis junk rows + linked history (136 rows).
- [x] Guard upsertWithProvenance: new inserts with price ≤ £1 stay inactive with a `suspicious_price` warning (deployed to all 8 scrapers).
- [x] Verify no active £0–£1 rows remain (0 rows).
- [x] Diagnose critical SOC incidents: broken_url storms were HTTP 429 rate-limit false positives from scrape-and-verify (medichecks 108, clinilabs 112 alerts/3d).
- [x] Fix scrape-and-verify: 429-after-retry now treated as inconclusive — no alert, url_verified untouched (deployed).
- [ ] Verify next daily url-verification run (05:15 UTC cron) produces zero 429 broken_url alerts.
- [x] Resolved all 85 open broken_url SOC incidents as false positives; zero critical/high incidents remain open.
- [ ] London Health Company partial runs: mhc-shopify-rich-sync fuzzy-matcher leaves 7/16 tests in needs_review (name drift vs Shopify feed). Name renames rejected by user; alternative = set provider_test_id from feed handles (all LHC rows currently NULL) pending confirmation the sync matches on it.
- [x] Medichecks: capture biomarker lists + provider-verbatim sections from product pages (195/200 biomarkers & prep/limitations, 41 "what can I learn"); parser `_shared/scrape/medichecksProductPage.ts`, enrichment in `medichecks-firecrawl` (runs each sync).
- [x] Surface provider-verbatim sections on test detail page + modal; biomarker empty state distinguishes capture gap from unpublished data.
- [ ] Extend page-level enrichment to remaining providers (randox, goodbody, clinilabs, lola-health, LML, LHC, medical-diagnosis) — each needs its own page parser.
- [ ] Route-split listings (home kit vs clinic vs nurse visit) across category/provider listings.
- [x] Correct London Medical Laboratory Allergy Complete allergen count, collection wording and £3.99/£35/£80 charges; preserve them in future scrapes.
- [x] Use the supplied Lola Health add-on kit image on all Lola add-on test cards without changing stored provider images.
- [x] Present and install three approved licensed real-stock hero images with branded slogans in a six-slide homepage sequence.
- [x] Correct the three slogan slides with art-directed mobile/desktop photos and responsive live text so no wording is cropped.
- [x] Phase 0 audit closed to the limit of agent access: migration reconciliation executed (93 marker files, 33 policy exclusions), `public.profiles` retired reversibly, storage prefix and bucket controls regression-tested.
- [ ] Phase 0 exit gate — blocked on the site owner: Supabase dashboard verification (auth policy, backups/PITR, cron inventory, live grants, bucket `allowed_mime_types`) and the `SUPABASE_DB_URL` repository secret for the live migration parity check.
- [x] Health Intelligence groundwork schema: 18 additive tables, RLS and grants throughout, `SECURITY DEFINER` helpers moved to a non-exposed schema, Supabase linter clean.
- [x] Canonical health contracts, release state machine, longitudinal series maths and health-record read layer, with 19 tests.
- [x] Forth Connect competitive architecture review; capabilities cherry-picked into backlog F.A-F.I, proprietary scores explicitly refused.
- [ ] F.A release transitions as server functions writing an audit event in the same transaction.
- [ ] F.I manual-entry adapter, then document upload, as the reference ingestion implementations.
- [ ] F.B longitudinal charts on the health dashboard once observations can exist.
- [ ] F.G notification dispatch abstraction and preference screen.
- [x] Inset all live hero content by 57px at tablet/desktop widths, preserving mobile, and verify wrapping at 390px, 768px and 1280px.
- [x] Apply the canonical eight-colour category palette to navigation pills and universal test-card category tags; verify populated women’s and cancer routes plus the at-home adapter path.
- [x] Update all five homepage hero slides and verify responsive copy avoids people at six widths.
- [x] Show active tests without images (All Tests/catalogue), brand-tile fallback; report 5 uncategorised tests
- [ ] Security: Assisted Test Finder and Hidden Gap Detector AI calls restricted to signed-in users
- [ ] Security: Assisted Test Finder and Hidden Gap Detector AI calls restricted to signed-in users
- [x] Reformat the whole site and verify types, unit tests and production build.
- [x] "Know What's Inside" 30s video ad delivered: 5 approved scenes animated at 1080p, stitched with music bed and brand card; seams verified.
- [x] Speed pass: right-size logos (WebP), Shopify card image resizing, keepalive web-vitals beacon, React Query biomarker library, explicit column lists, restore 28 Sep plan file.

## Code review fixes (Blood Taken Media Section draft, 19/10/2026)

- [x] 1. Collection fee rules table + view staged as a draft migration (applies on accept); types.ts regenerates on accept
- [x] 2. Hardcoded Clinilabs fee removed; fees read from unified_provider_tests
- [x] 3. Fee labels: self-arranged wording, pence formatting, tests
- [x] 4. Panel view no longer writes placeholders into the compare tray; store guards; tests
- [x] 5. Homepage card: "Price checked", fee line, new footnote
- [x] 6. Assistant: lazy panel, plugins removed, server hardening, fee data, storage guards, privacy copy
- [x] 7. Decision infrastructure copy and image alt corrected
- [x] 8. How We Rank reviewer, fixed review date, refresh copy
- [x] 9. Homepage mission copy and accessible quiz button colour
- [x] 10. Test finder: anonymous, 8/min and 30/day per IP, Deno tests (deploy from main chat after accept)
- [x] 11. Em dashes removed from touched copy
- [x] Swapped "Trusted by users" and "Why YourHealth Checkup" on the homepage and placed "Featured Partner of the Month" above the moved section; order guarded by a unit test.

- [x] 06/11/2026 open items: acronym normaliser at render time (IgG etc.), font weights trimmed, article images to WebP + img dimensions, Cookiebot no-shift guard, comparison tray lazy + 16 unused packages removed, 44px touch targets in shared components, chat button hides on scroll-down (<640px), drawer scroll-position fix, deep scan reviewed, e2e 69/69 per project. Not published; no database changes.

## Part 11 (queued after part 10)

- [x] Hero: still image only below md / reduced motion / Save-Data; update e2e
- [x] Homepage fingerprick + clinic images 320/640 WebP; dedupe PSA and Goodbody widths
- [x] 24px tap targets: guides breadcrumbs, cancer-screening-compare names, conditions "View tests"
- [ ] Health-data removal — ON HOLD: conflicts with 29/10/2026 owner rule withdrawing the prohibition; needs confirmation
- [x] bun.lock only: workflows to setup-bun, delete package-lock.json, docs
- [x] Delete blog-aggregate.yml; update CLAUDE.md and EDGE_FUNCTIONS_OUTSIDE_REPO.md

## 6 December selected security findings

- [x] Bind Apify imports to server-recorded provider runs; both handlers reject unbound datasets before fetch/write and accept simulated bound imports.
- [x] Remove recovery IP addresses from diagnostic logs; all four simulated paths passed.
- [x] Prepare docs/selected-security-review.sql for Claude; production read-only inspection confirms five database findings remain active until application and verification.
- [ ] Apply and verify the five database fixes: blocked on Claude review/application, with no database changes permitted here.
- [ ] Sign-in throttle redesign needs confirmation before removing its shared-network blocking behaviour.
- [x] Deployed three changed functions; live invalid credentials return 401. Seven selected statuses updated, none ignored; 1,380 unit and 12 focused Deno tests plus changed-code lint passed.
- [x] Corrected the incident-event detail type to exclude null; automatic preview build is OK and all 1,380 unit tests passed.
- [ ] Authenticated production success flows remain unverified without an approved real account/catalogue replay.

## Crux Control fixes, part 1 (14/12/2026)

- [x] A1 CSP reports: URLs cut to scheme + host + path, emails redacted, 300-character cap, in the site route and the csp-report function source.
- [ ] A1 follow-up: csp-report edge function not redeployed (no deploy instruction), so csp_reports still stores full URLs until it is.
- [x] A2/A3 Category values must be a plain slug of at most 50 characters before any filter string is built; injection tests added.
- [x] A4 hidden-gap-detector: age 18 to 100, fixed gender and lifestyle lists, constant system message, 503 without its AI key. Deployed. (Rebuilt on Claude on 29/12/2026, open to visitors.)
- [x] A5 Assistant: 10/min and 30/hour per address, 300/hour in total, fail closed. Finding accepted.
- [ ] "Saved tests without MFA" finding left open for the owner's database fix.
- [x] B6 scraper-health-check: one check per real provider, dedupe against any open alert, no-products-in-24-hours rule. Deployed.
- [x] B7 scrape-and-verify: empty Shopify feed goes to the HTTP check, only 404/410/redirects are broken, repeat alerts skipped. Deployed.
- [x] B8 Biomarker differences moved to metadata.review_items in mhc-medichecks-sync and mhc-page-scrape. Deployed.
- [x] C9/C10 mhc-shopify-sync: empty feed is an error run; Lola page fallback with LOLA_FALLBACK_WRITES = false. Deployed.
- [ ] C10 owner decision: turn Lola fallback writes on (8 stored prices are £10 below the site).
- [x] D11 to D16 admin fixes: image hosts, probe wording, recovery email field, 15-minute wording, single ops subtitle, affiliate table spacing, live unmapped count.
- [ ] D12 to D16 not checked in a signed-in admin browser session; site not published.

## Crux Control fixes, part 2 (14/12/2026)

- [x] A1 to A5 Lola: sitemap and product-page sync is the normal path, writes on (`LOLA_PAGE_SYNC_WRITES`), two-run delisting rule. Deployed. One authorised run: 95 seen, 8 updated, 87 unchanged, 9 pending deactivation.
- [x] A1 follow-up: owner removed Lola from `mhc_prefetch_shopify_feeds()`; recorded in the part 3 parity file.
- [ ] A4 follow-up: the 9 pending Lola rows are deactivated on the next run (06:08 UTC cron) if still gone. Confirm.
- [x] Lola page sync adds new blood tests (not a gift card, type test or add-on, under Blood tests); gift cards and MRI scans never. Deployed 14/12/2026; no-write trial: 7 gift cards and 35 scans excluded, nothing eligible today.
- [x] New Lola rows: image copied to storage and category from the section mapping (part 3, 16/12/2026).
- [x] A6 Ten Lola images copied to storage; all 104 active Lola images are now in our storage.
- [x] B7/B8 Performance, Automations and Operations status read admin_cron_overview() and mcp_web_vitals_summary().
- [x] B9 Invocation log helper on 24 functions. Deployed; rows confirmed in edge_function_logs.
- [x] B10 Encryption key from ENCRYPTION_KEY then Vault; status page shows the source; VITE_ENCRYPTION_KEY secret deleted.
- [x] B11 soc-cluster attaches to the open incident for the same source and entity; scraper-alert incidents auto-resolve. Deployed; first attach confirmed live.
- [x] B12 Platform health uses head-only counts in parallel.
- [x] B13 Affiliate imports: qualified, recorded and automated clicks with the clicks rule.
- [x] B14 Biomarker audit: Apply blocked for junk labels, errored runs and runs over 14 days; older runs behind a toggle.
- [x] B15 Parity file supabase/migrations/20261214040000_crux_control_fixes.sql written, not executed. Replaced on 16/12/2026 by verbatim files for the versions production recorded (docs/MIGRATION_RECONCILIATION.md, 16 December 2026 update).
- [x] C16 Biomarker lists: Goodbody 30 to 46 listings with a list, 12 marked not stated; Clinilabs 134 to 139.
- [x] C17 Lupus Anticoagulant: page is live but out of stock with no price, so each run leaves it untouched. Not a delisting case by the page rule.
- [x] D18 Search and Export built behind admin and two-step server checks.
- [x] D19 csp-report deployed; stored report confirmed sanitised.
- [x] D20 Scan re-run; saved-tests finding marked fixed.
- [ ] Not checked in a signed-in admin browser session (no admin session available here); site not published.

## Crux Control fixes, part 3 (16/12/2026)

- [x] 1 Alert routing offers the six types that are sent; new recipients get all six; stored types no longer offered are labelled and kept.
- [x] 2 soc-cluster emails a new critical or high incident (soc_incident_opened); never on signal_added. Deployed with security-alert-notify.
- [ ] 2 follow-up (owner, database): the soc_incidents_notify trigger still posts its own incident payload. The sender now ignores it, so the trigger can be dropped.
- [x] 3 Send test per recipient through an admin server function; logged in admin_activity_log. Needs a site publish.
- [x] 4 A resolved or suppressed incident holds until a new signal arrives. Deployed.
- [x] 5 Delisting closes broken_url alerts: Lola page sync in the same run; soc-cluster sweep within five minutes for the database reconcile job and its 72-hour rule. Deployed.
- [x] 6 Parity file supabase/migrations/20261214050000_crux_control_fixes_2.sql written, not executed. Replaced on 16/12/2026 by verbatim files for the versions production recorded (docs/MIGRATION_RECONCILIATION.md, 16 December 2026 update).
- [x] 7 Test mapper page shows every error and stays usable; key message and disabled run buttons while the key is missing.
- [x] 7 follow-up: ai-test-mapper reports a missing key in words. Rebuilt on Claude on 29/12/2026.
- [x] 8 New Lola rows: image copied to storage in the same run; category from the section mapping, otherwise flagged in the run's review items. Deployed.
- [ ] 8 follow-up (owner): no mapping exists for Lola's "blood-tests" section, so every new Lola row is flagged until one is added.
- [ ] Not checked in a signed-in admin browser session; site not published.

## Penetration test fixes (16/12/2026)

- [x] Parity file supabase/migrations/20261216050000_catalogue_repair_and_dedupe_parity.sql written, not executed; cleanup review file marked applied. Correction: the Supabase GitHub integration applied this file to production at 12:24 UTC on 16/12/2026 when it reached main. Each statement in it was a no-op there, and production recorded version 20261216050000, so the file stays in supabase/migrations.
- [x] 1 to 4 Edge functions: web-vitals limit, malformed JSON is 400, hourly email caps, complaint acknowledgement without the name. Deployed and checked.
- [ ] 4 follow-up (owner): landing-signup is deployed outside the repository; its capped copy is in docs/edge-functions-outside-repo and needs an owner deploy.
- [x] 5 storage.googleapis.com removed from the CSP and the root route.
- [x] 6 Page routes answer 405 to non-GET/HEAD.
- [x] 7 Promotion button goes through an admin server path and shows the result. promote-provider-tests deployed with the shared service-role check; not run.
- [x] 8 Card details cached on the server, shared edge cache tier, first-screen details only in the HTML.
- [ ] 8 follow-up (owner decision): /wellness still renders 211 cards on the server (about 2.8 MB of HTML); showing the first cards and loading the rest on request would cut it.
- [x] 9 Entry script split (sonner, translator, page data out of the entry).
- [ ] 9 follow-up: the Supabase client (208 KB) and i18next still load on every page.
- [x] 10 Listing pictures in the first two rows are no longer lazy; hero picture carries its real size.
- [ ] 10 follow-up: the 12.5 s desktop LCP in the field was not reproduced in the lab (the hero video does not play in the test browser).
- [x] 11 Dependency audit: one high (cross-spawn) and three lower fixed within ranges.
- [ ] Needs a site publish; not checked in a signed-in admin session.
- [x] 4 sweep: the contact form (site server) now has 5 messages an hour per visitor, 30 acknowledgements an hour in total, and no visitor name in the acknowledgement.
- [ ] 7 sweep (owner decision): "Verify URLs" on Crawls has the same 401; fixing it needs scrape-and-verify changed and deployed.
- [ ] 10 sweep (owner decision): provider catalogue and /compare listings still lazy-load every card picture; not measured.
- [ ] 3 sweep (owner decision): blood-test-analysis, sports-test-recommendations, test-recommendations, encrypt-sensitive-data, provider-scraper and ai-test-mapper answer 500 to malformed JSON, to signed-in callers only.

## Selected security fixes (17/12/2026)

- [x] Newsletter signup uses insert-only duplicate handling, with no subscriber lookup or opt-out changes.
- [x] Export downloads and completed manifests require a server proof bound to the job, owner, expiry and output; regression tests cover forged and altered exports.
- [ ] Owner deployment: deploy newsletter-subscribe and fhir-export, then check live signup and signed export requests. No deployment or database change was made here.

## Homepage LCP preload filter (22/12/2026)

- [x] Initial homepage script preloads reduced from 36 to 3 through TanStack's generated manifest; browser JavaScript and dynamic-import maps are unchanged.
- [x] Three-run lab comparison at 1.6 Mbit/s, 150 ms latency and 4x CPU: median LCP 4.128 s to 2.220 s; hydration and catalogue interaction checks passed; 1,540 tests passed and the production build passed.
- [ ] Owner publish and production measurement. The local wellness catalogue returned the same pre-existing unavailable response before and after, so its full rendering was not verified. Nothing was published.

## Homepage catalogue card consistency (23/12/2026)

- [x] Reuse the weekly UniversalTestCard for the lower nine-provider grid; retain its distinct catalogue selection and existing detail modal.
- [x] Desktop (1280px) and mobile (375px): all nine images are square and uncropped, borders and provider strips match the upper grid, and the existing detail modal opens and closes. All 1,540 unit tests passed; changed-file lint and platform build passed.
- [x] Smoke suite attempted but could not launch its missing Node Playwright Chromium executable; Python Chromium checks above passed. No publishing or database changes.

## Price sync two-step sign-in (23/12/2026)

- [x] Owner approved a one-off apply on 28/12/2026. Applied as migration `20261228064245`; live function body matches the reviewed draft exactly, grants unchanged. aal1 and missing-aal refusal cases added to `scripts/sql-tests/price-sync.test.sql`.

## Manual price sync page count (28/12/2026)

- [x] Draft `docs/price-sync-feed-list-review-2026-12-28.sql` and `scripts/sql-tests/run-feed-list.sh` written. Nothing applied.
- [x] Owner approved with corrections (Lola's mark, unreadable pages, pages still arriving). Committed as migration `20261228103300`.
- [ ] Live check after the GitHub integration applies it: `docs/price-sync-feed-list-review-2026-12-28.md`.

## Preview copies calling live sync functions (28/12/2026)

- [x] Cause confirmed; draft SQL, replay patch and throwaway-database test written. Nothing applied.
- [x] Owner approved. Migration `20261228095038` and the replay adaptation committed; the pull request 100 copy was fixed by hand by the owner.
- [x] Owner confirmed live has `20261228095038` (535 versions), with the function, grants and returned secret correct.
- [x] Drafts and a full-replay test written for the stop at `20261216030325` and for `mhc-shopify-prefetch` on copies. Nothing applied.
- [x] Owner approved. Migration `20261228101344` and three replay adaptations committed; the owner ran the feed function by hand on both copies.
- [ ] Separate live check once the GitHub integration has applied `20261228101344` (expect 536 versions), then merge `main` into pull requests 100 and 93.

## Brand renamed to YourHealth Checkup (30/12/2026)

- [x] Site copy, page titles, share picture, footer, emails, assistant and test finder instructions, public data feeds, documents and saved rules use "YourHealth Checkup". The web address, email addresses, social handles, robot names and tracking tags keep their spelling.
- [ ] The welcome email sent by `landing-signup` still uses the old name: it is deployed outside this repository, so the owner updates it there. Its copy under `docs/edge-functions-outside-repo` stays as deployed until then.
- [x] Registered company name changed to YOURHEALTH CHECKUP LTD in the code and documents.
- [x] Owner confirmed the exact registered spelling.
- [ ] Owner publishes once Companies House shows the new name.

## One reply time (02/01/2027)

- [x] Every reply time on the site and in emails is "within 14 working days", from one shared constant with a guard test.
- [x] Out-of-date About section (funding, partner count, launch date) removed.
- [ ] Owner publishes the pages; merging redeploys `submit-complaint`, so its email changes first.

## Review scores policy and honest consumer law wording (02/01/2027)

- [x] No page, email, prompt or public file says we comply with the CMA, the DMCC Act, the ASA or consumer law; guard test added.
- [x] `/review-scores-policy` page, listing link rule in the refresh function, listing link beside each score, and a remove action in Crux Control (Provider monitoring).
- [x] Owner deployed the function and approved `docs/access-rules-review-2027-01-02-review-listings.sql`; prepared `20270102165200` for the GitHub integration with executable SQL and rollback unchanged. Medichecks and Clinilabs stay hidden until their own pages link the listing beside the score (owner's decision); their rules do not change.
- [ ] After `20270102165200` reaches live: check the columns, the public read rule and the two admin functions, then confirm the next :52 check stores Lola Health and GOODBODY only. Publish after that.
- [ ] Owner decides: whether legal and regulatory advisers help with the fair trading policy.
