# Shared library code

- Page routes answer GET/HEAD only (`page-methods.ts`); `/api` and server functions are exempt. Why: PUT rendered pages.
- Route files import page data inside loaders; after-load UI mounts via `DeferredAfterInteractive`. Why: entry script size.
