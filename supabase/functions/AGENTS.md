# Edge functions

- Lola Health syncs from its sitemap and product pages inside `mhc-shopify-sync` (rules in that folder's AGENTS.md); removing it from the prefetch list is a database change. Why: Lola left Shopify.
- Functions called by pg_cron, plus the CSP, alert and encryption functions, wrap their handler in `withInvocationLog` (`_shared/invocation-log.ts`): one `edge_function_logs` row per call, written after the response, never a body, URL or address. Why: Crux Control's function tables read that log.
- `soc-cluster` attaches signals to the open incident with the same source, entity and kind (`cluster.ts`) and creates one only when none is open. Why: hour-keyed matching opened a new incident every hour.
- The field-encryption key resolves through `_shared/encryption-key.ts`: `ENCRYPTION_KEY`, then Vault via `get_encryption_key()`; never a `VITE_` name. Why: Vite inlines `VITE_` values into browser code.
- An admin check calls `has_role` through a client carrying the caller's token, never the service key. Why: for the admin role it reads the caller's two-step sign-in level and answers false without it.
