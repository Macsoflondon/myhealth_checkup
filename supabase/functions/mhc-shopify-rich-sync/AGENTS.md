# Shopify store syncs

These rules hold for Goodbody Clinic and London Health Company (this function), Clinilabs (`mhc-shopify-sync`) and Medichecks (`mhc-medichecks-sync`). All four run `_shared/scrape/store-sync.ts`.

- A stored test is matched by its product address, then by the same full name. Never by similar words. Why: a word match treated PrenatalSAFE 3 and PrenatalSAFE 5 as one test and could give a test another product's price.
- A job that reads one feed page (Medichecks) matches by address only, and a product with the name of a listed test is never added beside it. Why: the listed test may be on another page, and the two would take turns writing one row.
- Such a job is "partial" when its page lost more than a quarter of a full page (62 products) since its last good run, or held more than three of our tests and now matches none, for a week at most. Why: it cannot count missing tests, and half a page used to be a success. Medichecks' page 3 holds clinic visits only, so finding no test there is a success.
- The run of the last page any job reads is "partial" when that page is full. Why: a test on the next page would go unchecked and be hidden after 72 hours.
- A new Clinilabs test takes its sample from its title when the title names urine, stool, saliva or a swab. Why: its feed says it nowhere else, and without it the test shows a blood-draw fee.
- A product is added only when its title and options are a sample you give, it has a price and it has no stored row. A gift card, scan, service, add-on, spare part or subscription is never added. Why: the site compares tests that can be bought on their own.
- A rule about titles can keep a product out, but it never drops a test that is listed: that becomes a review item. Why: "TRT (Testosterone Replacement Therapy) Blood Test" reads like a spare part to a careless rule.
- Route flags, draw costs and fees come from the provider's own options or tags (`_shared/scrape/collection-routes.ts`). A route that is not sold is null, never 0. When the source names no route, the stored columns are left alone. Why: 0 means "included in the price", and a renamed tag once could have blanked a whole catalogue. One priced Goodbody option with a name we do not know counts as naming none.
- A switched-off test comes back only when the change log shows that a job switched it off and no person ever did (`automaticallyRetired`). A switched-off test with no log entry counts as a person's decision. Why: a sync must never undo the owner.
- Nothing is added when the feed, the stored catalogue or the change log could not be read whole. Why: a half read would add tests twice.
- The sync never writes a category. It stores the provider's own section in `source_section` and the database rules choose. A test with no rule becomes a review item. Why: categories are never guessed from a name.
- Biomarker lists and counts follow the shared rule in `../AGENTS.md`: the provider's list replaces a different stored one. Clinilabs publishes no list in its feed, so its title only fills an empty one. Why: a stored list nobody corrected stayed wrong for good.
- The run is "error" when the feed cannot be read or is empty, and "partial" when a feed page, a price or a write is missing. Why: the delisting job acts only after a "success".
