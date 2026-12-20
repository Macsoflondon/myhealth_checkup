# Shared library code

- Page routes answer GET/HEAD only (`page-methods.ts`); `/api` and server functions are exempt. Why: PUT rendered pages.
- Route files import page data inside loaders; after-load UI mounts via `DeferredAfterInteractive`. Why: entry script size.
- Public HTML is cached in the Worker Cache API by `src/server.ts` (`src/lib/server/public-html-cache.ts`); stored pages swap the nonce for per-body script hashes; credentials, admin, account and `/api` bypass. Why: hosting caches no HTML and a stored nonce would be shared. Module scope holds finished values only, never pending promises.
