# Catalogue services

- `publicCatalogueRead(..., { shared: true })` adds the edge Cache API behind the isolate memo; never stores empty results. Why: new isolates repeated every read.
- Listing loaders prefetch first-screen card details only (`first-screen-details.ts`); `view-pricing` is never dehydrated. Why: HTML size.
