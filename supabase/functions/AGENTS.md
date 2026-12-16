# Edge functions

- Lola Health syncs from its sitemap and product pages inside `mhc-shopify-sync` (rules in that folder's AGENTS.md); removing it from the prefetch list is a database change. Why: Lola left Shopify.
- Functions called by pg_cron, plus the CSP, alert and encryption functions, wrap their handler in `withInvocationLog` (`_shared/invocation-log.ts`): one `edge_function_logs` row per call, written after the response, never a body, URL or address. Why: Crux Control's function tables read that log.
- `soc-cluster` attaches signals to the open incident with the same source, entity and kind (`cluster.ts`) and creates one only when none is open. Why: hour-keyed matching opened a new incident every hour.
- The field-encryption key resolves through `_shared/encryption-key.ts`: `ENCRYPTION_KEY`, then Vault via `get_encryption_key()`; never a `VITE_` name. Why: Vite inlines `VITE_` values into browser code.
- An admin check calls `has_role` through a client carrying the caller's token, never the service key. Why: for the admin role it reads the caller's two-step sign-in level and answers false without it.
- `security-alert-notify` routes exactly the types in its `alerts.ts` (parity-tested against `src/lib/admin/alert-types.ts`); a test alert names one recipient, and an incident payload with no lines (the `soc_incidents_notify` trigger) is not sent. Why: `soc-cluster` emails a new critical or high incident itself, so the trigger's copy would be a second email.
- `soc-cluster` drops signals a resolved or suppressed incident already covered (sampled id, or no newer than its close) before opening a new one. Why: the 24-hour re-read re-opened resolved incidents.
- A sync that deactivates a test closes its open broken_url alerts (`_shared/scrape/broken-url-alerts.ts`), and `soc-cluster` sweeps the rest every run. Why: `reconcile_delisted_provider_tests()` runs in the database and cannot close them itself.
- `promote-provider-tests` picks a master through `match.ts` against every active master (existing mapping, exact name, then fuzzy in category). Why: matching a 50-row sample created 136 duplicate masters in August 2026.
- A stored total comes from `_shared/scrape/expected-total.ts`, parity-tested against `computeTotalExpectedCost`. Why: a second total rule made stored and displayed totals disagree.
- An out-of-stock provider page is a review item, never a run error: `mhc-page-scrape` writes only `in_stock = false` for it. Why: an expected provider state must not mark runs partial or count against Platform health.
