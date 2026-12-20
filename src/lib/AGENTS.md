# Shared library code

- Page routes answer GET/HEAD only (`page-methods.ts`); `/api` and server functions are exempt. Why: PUT rendered pages.
- Route files import page data inside loaders; after-load UI mounts via `DeferredAfterInteractive`. Why: entry script size.
- Public HTML is cached in the Worker Cache API by `src/server.ts` (`src/lib/server/public-html-cache.ts`); stored pages strip nonces and hash only scripts carrying the render nonce, with a six-hour stale limit; credentials, admin, account and `/api` bypass. Why: shared nonces and injected-script hashes are unsafe. Module scope holds finished values only, never pending promises.
