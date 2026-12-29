# London Medical Laboratory sync

- Pages are read one at a time, oldest check first, and the run stops asking for pages after 100 seconds. Why: the run log has to be written, and every page has to get its turn when the catalogue is longer than one run.
- The price comes from the page's own product record, never from the first pound sign. Why: the first pound sign can belong to something else on the page.
- 404, 410 and an address that opens another product are answers, not failures: the test is gone. Any other unread page makes the run "partial" and is named. Why: the delisting job acts only after a "success", so a provider outage must not look like one, and a removed test must not block it.
- A test whose page is gone is followed to a new address only when a product on sale has the same full name. Why: the provider corrected a spelling in the address of Female Hair Loss Advanced in November 2026 and the test disappeared from the site.
- New tests, tests brought back, categories and biomarker lists follow the same rules as the Goodbody and London Health Company sync (see `mhc-shopify-rich-sync/AGENTS.md`).
- Products on sale are the shop's "all" page together with every section page, read after the listed tests. Why: on 29 December 2026 the "all" page named 34 of the 37 products on sale, so Biological Age was never found.
