# Shopify price sync

- A first feed page with no products ends the run as "error" with "Shopify product feed empty" and writes nothing to provider_tests. Why: an empty feed logged as success hid a broken provider for days.
- The Lola fallback (sitemap, then one product page at a time, at least 1.5 s apart) may change only price and in_stock on rows matched by URL handle, only while LOLA_FALLBACK_WRITES is true, and never deactivates. Why: page-read prices are unreviewed until the owner turns writes on.
