# Shared library code

- Page routes answer GET/HEAD only (`page-methods.ts`); `/api` and server functions are exempt. Why: PUT rendered pages.
- Route files import page data inside loaders; after-load UI mounts via `DeferredAfterInteractive`. Why: entry script size.
- Public HTML is cached in the Worker Cache API by `src/server.ts` (`src/lib/server/public-html-cache.ts`); stored pages strip nonces and hash only scripts carrying the render nonce, with a six-hour stale limit; credentials, admin, account and `/api` bypass. Why: shared nonces and injected-script hashes are unsafe. Module scope holds finished values only, never pending promises.
- Sort options and default orders live in `listing-order.ts`, read by the controls and `/how-we-rank`; add a list or an option there, never in a component. Why: the page described sorts that did not exist.
- Every statement about commission comes from `affiliate/commission-disclosure.ts`, which reads the link settings in `affiliate-config.ts`; never type one in a page, prompt or static file. Provider link rel tokens also use its shared helpers, passing the catalogue provider ID for internal redirects. Why: pages and paid-link labels must agree with the same referral settings.
- What we say about consumer and advertising law comes from `legal/site-statements.ts`: aims, never compliance. Why: nobody certified it.
- Our reply time, and the legal limit for a data protection request, come from `supabase/functions/_shared/reply-time.ts` in pages, emails, the assistant and `llms.txt`; never type one. Why: pages and emails promised different times for the same message.
- Page titles pass through withBrand() in src/lib/seo/route-head.ts so every route and Helmet title ends with the brand once. Why: per-file suffixes drifted.
- Similar-test queries resolve canonical category slugs or category IDs and stop when neither exists. Why: raw nullable display categories must never become catalogue filters.
