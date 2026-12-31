# Architecture decisions

- Link checks use Shopify feeds and bounded waitUntil pools; local rules apply. Why: requests exceed limits.

- App/Edge article decoders have parity; repairs preserve dates.
- Build-only illustration resizing and prefetched details preserve artwork and SSR text.
- AutoReveal avoids React-owned DOM mutation to preserve hydration.
- Thin catalogue pools share base-ID card details; server-side evidence preserves category matching and add-on classification.
- Hosted kits use manifest-mapped 320/640px candidates; original source maps remain for large views.

- Site and Edge address helpers validate infrastructure-overwritten Cloudflare/gateway IP literals; callers retain their null/unknown fallback. Why: forwarded lists are caller-controlled and cannot key rate limits or consent evidence.

- Medical Diagnosis batches sitemap and stored paths five ways; only priced product pages refresh validation or reverse recent automatic delists, never manual delists. Why: discovery gaps and unreadable prices must not masquerade as freshness.

- Scraper identity matching prefers stored product URLs before name fallbacks; URL verification rejects homepage/non-product redirects. Why: provider renames must not freeze prices or send booking clicks to unrelated pages.
- Sign-in limiting: Supabase Auth limits plus local lockout; `auth-throttle` stays an inert 410 stub. Why: caller-claimed failures let shared-network users lock others out.

- Public catalogue loaders and rendering hooks share query factories; router dehydration restores successful query data once. Why: listing cards must render in initial HTML without duplicate hydration fetches.
- Public catalogue DTO reads use a bounded five-minute isolate-local memo, never authenticated or clinical data; HTML cache headers remain unchanged until hosting behaviour is verified. Why: repeated public reads should avoid redundant queries without sharing user responses.
- Product-image sizing uses allowlisted public Storage/Shopify transforms and explicit bundled variants; marquees use measured compositor animation gated by viewport, visibility and reduced motion. Why: source artwork and motion speed must stay unchanged while bandwidth and idle work fall.

- EDGE sync uses external mhc-edge-sync, byte-exact docs source and app/Deno parity. Why: GitHub 403.

- Navigation: the brand-bar drawer is the full nav at every width; DesktopCategoryToolbar renders below it in the hero, MainLayout and legacy Header. Why: public desktop pages need consistent category access without duplicating the homepage toolbar.

- FHIR shared reads require the owner's latest export consent and prohibit response caching; withdrawal updates all active export-consent records so older grants cannot restore access.
- Translation quotas use the server-verified user ID and fail closed on quota-storage errors, because request forwarding headers are caller-controlled.
- Approved access hardening keeps health-score writes and rejected scrape-label reads internal, and restricts kit-image listing without changing public image delivery; database changes remain drafts for Claude to apply.

- Public comparison metadata and JSON-LD belong in route heads through the shared SEO builders; test Product offers use provider-listed prices and omit unverified stock claims, so SSR and visible catalogue evidence cannot diverge.

- Provider article listings share one live query and image renderer; valid source images take priority, with local topic illustrations on missing or failed images, so category guides cannot silently use dated fixtures.

- Category mappings retain full biomarker lists and confirmed collection variants, including zero-fee routes, so previews cannot truncate modal counts or lose home-nurse availability.

- Lola add-on presentation and homepage eligibility share a source-backed status resolver; explicit provider add-on categories or opening descriptions override a conflicting false flag without altering stored catalogue data.

- Homepage pools exclude upper identities below; unranked rows get no popularity badges. Why: avoid repeated kits.
- Public member sign-in is withdrawn: /auth and every account address (`ProtectedRoute`) show `MemberAccountsPage`, and no public page links to /admin/login. Why: member registration waits for launch, and a visitor has no use for the admin sign-in.
- The shared provider roster includes EDGE, and both homepage showcases render the complete selected set without a separate eight-card cap; configured provider identity never supplies fabricated catalogue rows or accreditation. Why: roster counts and card eligibility must agree without claiming activation is verified.

- Public assistant history uses only the dedicated server-only CHAT_SIGNING_SECRET for bounded-age reply proofs; validate every supplied assistant reply before truncation, reject invalid history with HTTP 400 and timestamp/endpoint/reason-only logs, and reset client history so untrusted roles never reach the model.

- Error-boundary diagnostics render only after the existing server admin/MFA endpoint verifies the current user; failed, pending or signed-out checks render no diagnostic DOM so public fallback pages never expose the tab or stack.

- Provider navigation and profile lookup use the shared provider-ID normaliser; legacy aliases redirect to canonical profiles so directory links and catalogue lookups cannot disagree.

- Randox scrapers share their pure sample parser under `_shared/scrape`, because edge deployment bundles include shared files but not sibling function folders.

- Homepage bands use the hero's available outer width and homepage-section-inner for shared gutters; the featured partner is not hidden behind a lazy-mount reveal, so empty navy reservations cannot precede its heading.

- Test-card pictures share TestCardImage and use source product URLs with a neutral failure fallback; provider identity logos remain separate so image behaviour cannot drift across listings.
- Audited Medichecks kit-only photographs live in the shared image resolver and take priority for their exact test names; all gallery slots reject blocked promotional images. Why: first-image scraping must not overwrite approved product photography or reintroduce promotions in detail views.
- Active comparison headers also render TestCardImage from the catalogue image_url alongside their existing provider identity logo, so stored kit photographs appear consistently without replacing provider identification.

- Collection variants use the view's selected-route pricing and public provider fee rules for additional routes; availability flags, not charges, establish clinic options so postage and clinical review cannot become blood-draw fees.

- The one public MCP server is `public-api/mcp` (`supabase/functions/public-api`): no sign-in, eight read-only tools, 120 requests a minute from one address. `/.well-known/mcp.json`, `web-mcp.json` and `/llms.txt` point to it, and `public-api/handler.test.ts` holds the two manifests in `src/discovery` equal to what it serves. `mcp-public` is retired and answers 410. Why: two servers gave two answers to one question.
- The signed-in MCP server (`src/lib/mcp/index.ts` → `supabase/functions/mcp`) keeps OAuth, admin role checks and audit logging of every admin call, failed ones included. Each tool allows an account 60 calls a minute (`user-limit.ts`). Why: favourites and admin tools need a verified user, and the SDK has no hook before a tool runs.
- Every AI call that is not Gemini goes to Claude through `supabase/functions/_shared/claude.ts` or `claude-stream.ts`; never add OpenAI or a second AI client. Why: the owner replaced OpenAI on 29/12/2026, and one client keeps limits, failures and logs the same.
- Mark anything a visitor typed, and any text AI wrote for them, `data-no-translate="true"`. Why: the page translator sends page text to a second AI service and stores it.
- Homepage comparison slots share one cached service-layer catalogue query and a single compact presentation component, so their appearance and panel allocation cannot drift.
- The homepage loader prefetches that shared public comparison query before rendering; query failure keeps the existing unavailable state instead of failing the page. Why: crawlers need source-backed comparison rows in the initial HTML, not a loading-only catalogue.
- The upper comparison reserves full blood count; deduplicate panel slugs before rotating the lower pair so no test panel appears in multiple slots.
- Reusable library exports live in the self-contained `src/design-system` subtree; preview routes and data services stay outside it so attached consumers receive no application dependencies.
- The library barrel imports its self-contained theme, not the preview stylesheet, so attached consumers receive the comparison utilities and tokens without site-wide application styling.
- Medical Diagnosis kit boxes are pre-rendered per test name in `src/assets/providers/medical-diagnosis-kits` and take priority over stored provider photos for that provider, so every Medical Diagnosis card looks consistent.
- Paid public AI endpoints on the site server count visitors through `sharedRateLimit` (`src/lib/server/shared-rate-limit.ts`, database counter, IP HMAC) and fail closed with 503. Why: per-isolate counters never trip and each call costs credits. The homepage test explainer was deleted on 12/12/2026 (git history holds it).

- Page, section and card headings use the shared type-page-title / type-section-title / type-card-title / type-body utilities in src/styles.css, sized to the homepage standard. Why: per-file hardcoded sizes caused heading drift across pages.

- Security headers (CSP, X-Frame-Options, Permissions-Policy, HSTS, nosniff, Referrer-Policy) are set by request middleware in src/start.ts from src/lib/security-headers.ts; zod runs jitless (src/lib/zod-jitless.ts, first import of each entry) so the CSP needs no unsafe-eval. Why: Lovable hosting ignores public/_headers and vercel.json.
- Category names that double as catalogue keys stay unchanged in data; menus render them through displayLabel() in src/lib/display-label.ts. Why: sentence-case display must not break catalogue matching.

- Product photos with baked-in provider promotions are blocked by path in src/lib/promotional-images.ts (checked in TestCardImage and resolveTestCardImage) and fall back to the neutral placeholder. Why: comparison content must not carry provider marketing.
- Page titles pass through withBrand() in src/lib/seo/route-head.ts so every route and Helmet title ends with the brand once. Why: per-file suffixes drifted.

- Anonymous visitors have no database write privileges; public writes go only through `/api/public/*` handlers using the server-only key with strict zod schemas, a 4 KB cap and the shared salted IP-hash limit in `src/lib/server/visitor-rate-limit.ts` (booking clicks: catalogue-validated, server-derived host, redirect to the catalogue URL only; quiz funnel: `/api/public/quiz-event`, known events and quiz node IDs only). Admin-only table writes carry restrictive aal2 policies. Why: public writes must pass server validation and admin edits must need two-factor sign-in.

- Provider star ratings come only from `provider_ratings`, read in `src/services/provider-ratings-service.ts`, and render through `ProviderRatingBadge` with their source and check date. A rating with no check date, or older than `MAX_RATING_AGE_DAYS` (60), is not shown anywhere. Never type a rating into the code and never publish a provider's score as structured data on a test. `refresh-trustpilot-ratings` uses Trustpilot's official API only (`TRUSTPILOT_API_KEY`), never its web pages. Why: hand-typed scores went stale, the pages are closed to bots, and each listed test was given its provider's score in search results (`src/lib/ci/__tests__/ratings-source.test.ts`).

- Accreditation comes only from `provider_accreditations`, read through `useProviderAccreditations()` (`src/hooks/queries/useProviderAccreditations.ts`), and every badge and detail line is worded in `src/lib/provider-accreditation.ts`. A row shows for `verified`, or `owner_confirmed` with a reference, and for the CQC only when the registration covers testing. Never type a scheme, a count or the word accredited into a page, a constants file or a route head, and never read the three `lab_*` flags of a test in a page. Why: four typed tables and about sixty sentences disagreed with the record for six of nine providers (`src/lib/ci/__tests__/no-typed-accreditation.test.ts`).
- A test whose `in_stock` is false shows "Sold out at the provider", offers no booking link and is left out of every cheapest pick, recommendation and assistant answer. Empty or true changes nothing. Read it through `useSoldOutTests()` or `withoutSoldOut()` (`src/services/sold-out-tests.ts`), a read kept apart from the prices. Why: four sold-out tests were offered with a Book button, and a column missing from the database must not take the prices down with it (`src/lib/ci/__tests__/sold-out-tests.test.ts`).
- The root route's loader prefetches both lists (`src/lib/public-page-facts.ts`), so the server render carries the badges and sold-out marks of the hydrated page.
- The test page's provider settings (`src/constants/providerTestPageConfig.ts`) hold a name and a logo, nothing else. The page says what the test's listed row holds, what the accreditation record shows and the one copy of contact details (`src/constants/providerContacts.ts`). Why: typed features called stool, urine and swab tests blood tests, and claimed a doctor's review the listing does not record.

- Educational test comparisons share a deduplicated public catalogue service and route-prefetched query, with deterministic panel/biomarker matching and tracked product links. Why: guide pages must not invent prices, counts or provider destinations.
- Similar-test queries resolve canonical category slugs or category IDs and stop when neither exists. Why: raw nullable display categories must never become catalogue filters.
- Public accessibility overrides live under the route-aware public-accessibility boundary and exclude brand identity. Why: text and form floors must not resize deliberate wordmarks or admin surfaces.

- AI test finder serves guests AI results; per-IP caps bound cost. Why: no account gate.

- script-src: nonce + 'self' and allowed hosts, no strict-dynamic/unsafe-inline; HTML private. Why: hosting adds nonce-free scripts.

- Category hubs share one layout; ROOT_CATEGORY_ALIASES maps empty slugs.
- Result files open via `openStoredFile()` (session download); no signed links. Why: links outlive consent withdrawal.
- `popular-test-website-data` cache reads need the same id/provider/URL catalogue match as writes.

- `ProviderComparisonTable` is row-per-test with client sorting; Lato and JetBrains Mono are self-hosted via @fontsource (`font-lato`, `font-data`); no font CDN.
- The database decides a test's page (`category_for_test()`): the confirmed decision for its provider and product path (`test_category_decisions`), then the rule for the provider's section, then the page it has. `category_pages` holds the 17 values allowed; triggers keep `canonical_category` and its label `category` in step, and a sync's own section goes to `source_section`. Never write either column from code. Why: a wrong first guess used to stay for ever.
- A category address reads its tests through `categoryListingFilter()`; `wholeCategories` in `subcategoryMap.ts` lists a category's tests without matching words. Why: matching words hid tests from their own page and put women's tests on the men's one.
- The host calls `src/server.ts` with the request only, and its `waitUntil` is on that request: take it through `platformWaitUntil()` (`src/lib/server/public-html-cache.ts`), never from `ctx`. With none, the page is stored before the response ends. Why: every stored page was dropped, so no visitor ever got a cached one.
- A test page's loader reads the test, its stock and its biomarkers, and `ProviderBookingLink` is its one booking link. A loader that reads outside the query cache calls `markRenderDegraded()` when the read fails, and no loader returns a query's result (`src/lib/ci/__tests__/loader-data.test.ts`). Why: a query a component starts never finishes on the server, and returned rows were written into the page twice.
- A long listing starts with 24 tests and `ShowMoreTests` adds the rest. Why: 184 cards made 3 MB of HTML.
- Complaint times come from `COMPLAINT_TIMES` (`supabase/functions/_shared/complaint-times.ts`), on pages and in emails. Why: four copies gave three answers.
- A test card is an `article` with sibling controls (a "View details" link, Compare, Book), and its picture layer is `aria-hidden` because the body repeats it. Its details, and a kit's, open in `DetailDialog` (`src/components/common/DetailDialog.tsx`), which holds the focus and gives it back. Why: buttons inside a `role="button"` were not announced, and the dialog left the keyboard on the page behind.
- Card adapters pass null for what a listing does not state, `undefined` for a description not read yet, the stored `test_name` unchanged, and the category as the database's label through `categoryLabel()` (`src/lib/category-label.ts`). The card words what is missing, once. Why: defaults written on the way read as facts, and a tidied name lost the test's picture.
- `compareStore` holds at most `MAX_COMPARE_IDS` tests and `add` says "full". The tray prints prices it reads now, never the stored copy. Why: a sixth test was dropped without a word, and a selection can be weeks old.
- `CompareService` and the card detail reads throw when a read fails, and the page shows `ReadFailed` with another try. Never catch a failed read into an empty list. Why: an outage read as "0 tests in this category", and a shared comparison link lost its tests.
- A visitor's words reach a filter string only through `sanitiseSearchTerm()` (`src/lib/search-term.ts`); a category only through `isSafeCategorySlug()`. Why: five sanitisers stripped five different sets, and a quote made the search fail.
- A page's offer states stock through `offerAvailability()` (`src/lib/stock.ts`): in stock, sold out, or nothing when `in_stock` is null. Why: category pages called every test in stock.
- What a provider states about a clinician's review comes from one read, `fetchReviewFacts()` (`src/services/review-facts.ts`, `useReviewFacts()` in a table), and is worded in `src/lib/clinical-review.ts`. Why: the listing view does not carry it, and the tables showed a cross or a dash.
- A listing's query leaves out descriptions and biomarker lists, and `TestLinksWithoutScript` links to the tests past the first 24. Why: the text of 184 kits put half a megabyte into /at-home-tests.
- `isLoading` from `useAuth()` stays true until the second sign-in step has been checked for that account. Why: a member page sent its reads before the code screen.
- The column guard (`query-columns-exist.test.ts`) trusts `types.ts`; `scripts/check-types-match-live.mjs` holds that file to the database each day.
- See also `supabase/functions/AGENTS.md`, `src/lib/admin/AGENTS.md`.
