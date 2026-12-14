# Shopify price sync

- A first feed page with no products ends the run as "error" with "Shopify product feed empty" and writes nothing to provider_tests. Why: an empty feed logged as success hid a broken provider for days.
- Lola Health never reads a feed: `?provider=lola-health` runs the sitemap and product-page sync (one page at a time, at least 1.5 s apart). It writes price, base_price, total_expected_cost, in_stock and the freshness timestamps on rows matched by URL handle, and never a phlebotomy or collection fee field. Why: Lola left Shopify, and its fee columns are a pricing decision the sync must not change.
- The Lola price is the lowest one-off variant, never a subscription, and a page with collection variants never falls back to the visible price. Why: the visible price is the selected variant, not the kit price.
- A Lola row is deactivated only when the sitemap no longer lists it and its page answers 404 or 410 or lands on a listing page, on two consecutive runs; 403, 429, 5xx and timeouts never deactivate. Why: an outage must not delist a provider's catalogue.
- Biomarker lists are filled only where the stored list is empty, and a provider's advertised biomarker_count is never overwritten. Why: hand corrections and advertised counts are the source of truth.

- A Lola sitemap product with no stored row is added only when its own page record says it is not a gift card, its product type is a test or an add-on, and its breadcrumb is Blood tests; gift cards and MRI scans are excluded by address before any request. Add-ons are stored with is_addon true. A product whose stored row is inactive is never re-added. Why: Lola's sitemap also lists gift cards, scans and kits the platform does not compare, and a delisting must not be undone by the sync.
