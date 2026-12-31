# Randox sync

- The name, price and stock come from the page's own product record (`readRandoxProduct`), never from the first pound sign or the page title. Why: the pages also embed other products.
- A sitemap that cannot be read, or lists nothing, is an "error". A page that did not answer makes the run "partial" and is named. 404, and an address that opens another page, are answers. Why: failed pages used to be skipped in silence and the run still logged "success", which is what the delisting job acts on.
- A listed test whose page says "Product Not Found" is removed (`randoxRemoved`), although it answers 200. Any other page without a product is unread. Why: one withdrawn test made every run "partial", and the delisting job then hides nothing of Randox's.
- The addresses are sorted before they are cut into windows. Why: a sitemap in another order could leave a product in neither window.
- An excluded product is refused by the database: by address, by name, or by the words that name it (`provider_test_exclusions`). Why: Randox changes addresses and names.
- The next run starts at this run's offset + limit, so a window that failed is logged with limit 0 and read again.
- The address says how the sample is given: `/product/home/` is a kit, `/product/clinic/` an appointment, and both are in the price. A listing that follows its test from one to the other takes the new flags, sample and wording. Why: it would show a clinic visit for a kit.
- A switched-off test is left alone and listed for a person. Why: Randox gives three addresses to one product (Signature), so a job cannot tell which old listing should return.
- Biomarkers come from the product's own record: its list ("What's included"), where a panel ("Iron Status") is a heading and never a biomarker, and the number in its selling points ("Up to 150 data points", "Over 45 biomarkers measured"), stored as that number. The shared rule is in `../AGENTS.md`. Why: the count was never read, and four panels showed headings as their biomarkers.
- The sync never writes a category, and never writes a picture (`randox-kit-images` does). Why: categories are never guessed from a name.
