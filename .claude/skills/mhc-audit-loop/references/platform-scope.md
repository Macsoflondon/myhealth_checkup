# Platform audit scope

For `[AUDIT-LOOP] platform`. Same loop, same evidence rules, wider surface. Work the
domains in this order — a security or compliance finding outranks a product one.

Do not attempt all of it in one pass on a repo this size. Split by domain, run the loop
per domain, and keep one ledger per domain under `docs/qa/`.

## 1. Security

- `npm run security:check` (secrets scan + RLS grants) — real output in the ledger.
- Supabase RLS: every table with user or provider data has policies; `mcp__Supabase__get_advisors`
  for the security lens; anon-key reachable tables reviewed deliberately.
- Edge functions (`supabase/functions/`): auth checks on admin functions, no secrets in
  source, cron calls going through the vault-backed SQL helpers rather than embedded keys.
- Admin cluster (`/admin/*`) and Crux Control (`/control`) — route guards actually enforce,
  client-side checks are not the only barrier.
- The `security-review` skill covers pending-diff review; this is the standing audit.

## 2. Compliance

- Medical disclaimers visible and non-alarmist on test, category and comparison pages.
- Nothing presenting the platform as a medical provider.
- Provider inclusion claims (UKAS, CQC, ISO 15189) backed by a real field, not hardcoded.
- Affiliate relationships disclosed; no pay-to-rank behaviour in ranking or sort code.
- Data collection limited to name, email, phone, saved tests, and no identifiable
  diagnostic data. Check forms, local storage, and analytics payloads. Raw medical
  results are no longer prohibited (the founder withdrew that rule): stage 2 stores
  them only inside the authenticated, consented personal health record, with recorded
  consent for each use, and never sends them to analytics or advertising.
- No silent tracking; consent mechanisms legible.
- No NHS-integration language implying something that does not exist yet.

## 3. Correctness

- Type safety: `any` escapes, especially in adapters where fields get dropped silently.
- Dead code: components no longer wired to a route (`src/pages/TestDetailPage.tsx` was
  one — confirm current state rather than trusting this note).
- Duplicate routes rendering divergent content for the same URL shape.
- Error and loading states on every data-fetching surface.
- React Query keys unique per parameter set.

## 4. SEO and i18n

- `npm run seo:check`, `npm run seo:structured-data`, `npm run sitemap`.
- Canonical tags, hreflang across all 11 locales, structured data validity.
- The bot-prerender path (`functions/_middleware.ts`, `functions/_known-routes.ts`,
  `scripts/prerender-routes.mjs`) still covers the routes that matter after any route change.

## 5. Performance and accessibility

- Bundle size on the heaviest routes; `scripts/audit-contrast.mjs` for contrast.
- Keyboard reachability and focus order on cards, filters and comparison controls.
- Touch targets at mobile width.
- Images sized and lazy where below the fold.

## 6. Deployment reality

Lovable hosting serves the live site: a page answers with an `x-deployment-id`
header, and the Lovable project reports the commit it serves
(`published_commit_sha`). Merging to `main` does not publish the site. It does
apply new migrations and redeploy changed edge functions, through the Supabase
GitHub integration. So after a merge the database and the functions are new
while the pages are still the last published version: check that every backend
change is safe with the pages now live, and never report a page fix as live
without reading what the domain returns.

`.github/workflows/deploy.yml` (Cloudflare Pages) fails on every push and
serves nothing; `vercel.json` and `public/_headers` are not read by the live
host. Do not cite either as protection.

## 7. Rules the platform audit of 30/12/2026 applied, and the check that holds each

Added here in the same session, as the loop requires, so the next run applies
them too. A rule with a check is one a build or a test run refuses to break.

| Rule | Check |
| --- | --- |
| Every button and link does something. No control sits inside another control. | `src/lib/ci/__tests__/no-dead-controls.test.ts` |
| Every internal link written in `src` resolves to a route or a public file. | `src/lib/ci/__tests__/internal-links-resolve.test.ts` |
| A menu link names a subcategory its page knows, and a compare link names a known category. | `src/components/header/navigation-links.test.ts` |
| A visitor's page never asks a function to fetch a provider's website. | `src/lib/ci/__tests__/visitors-never-start-a-scrape.test.ts` |
| What a page says about a test comes from its listed row. No hand-typed test list, result time, count or price, and no picture on a provider's server. | `src/lib/ci/__tests__/no-typed-test-data.test.ts`, `no-invented-turnaround.test.ts`, `src/lib/__tests__/price-source-guard.test.ts`, `src/hooks/queries/useActiveTestCount.test.tsx`, `src/services/featured-kits.test.ts` |
| No claim without a record behind it (certifications, review of results, encryption wording, typed "from" prices). | `src/lib/ci/__tests__/no-unbacked-claims.test.ts` |
| A test page shows the footer and the medical disclaimer. | `src/lib/ci/__tests__/test-page-footer.test.ts` |
| What a person types is never sent for translation, nor is an admin or account page. | `src/components/i18n/AutoTranslatePage.test.tsx` |
| A scheduled function answers an error status, with one sentence, when it did not do its work. | `_shared/scrape/run-outcome.test.ts`, each function's `index.test.ts` |
| A retired function keeps its folder and answers 410 without doing anything. | `popular-test-website-data/index.test.ts`, `update-provider-tests/index.test.ts` |
| In Crux Control a read shows through `ReadState`, its failure is put in an admin's words, and every action that writes, sends or starts something asks first. | `src/lib/ci/__tests__/control-read-errors.test.ts` for reads. No static check finds an action that does not ask: each was read by hand, and `confirm-button.test.tsx` tests the component |
| An admin address gets the admin security policy however it is encoded. | `src/lib/security-headers.test.ts` |
| Undo reopens only what its own action closed. | `soc-action/handler.test.ts` |
| The seven encrypted profile fields are one list for the browser, the functions and the database trigger. | `src/lib/ci/__tests__/sensitive-profile-fields.test.ts` |
| The secret scan reads dot files, knows this project's key types and fails when it cannot search. | `src/lib/ci/__tests__/secret-scan.test.ts` |
| Lint, the type check (unused locals refused), the Deno tests and the database scenario suites run on every pull request. | `.github/workflows/static-checks.yml` |
| No Deno test calls production unless `MHC_LIVE_FUNCTION_TESTS=1`. | `_shared/testing/live-test.ts` |
| The sitemap lists every indexable page. | `scripts/validate-sitemap.mjs` |
