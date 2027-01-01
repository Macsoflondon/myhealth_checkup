import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  buildLolaNewRow,
  lolaHandle,
  lolaProductUrlsFromSitemap,
  parseLolaProductPage,
  lolaGoneReason,
  runLolaPageSync,
  lolaStoredRowFee,
  lolaExcludedKind,
  lolaNewProductBlock,
  lolaPublishedMarkers,
  lolaStatedColumns,
  parseLolaProductFacts,
  lolaCategoryFor,
  type LolaNewRow,
} from "./lola-page-sync.ts";

const ld = (value: unknown) =>
  `<html><script type="application/ld+json">${JSON.stringify(value)}</script></html>`;
const offer = (price: string, purchase: string, availability = "InStock") => ({
  "@type": "Offer",
  price,
  priceCurrency: "GBP",
  availability: `https://schema.org/${availability}`,
  url: `https://lolahealth.com/products/x?v_id=1&purchase=${purchase}`,
});

Deno.test("sitemap discovery keeps Lola product pages only, once each", () => {
  const xml = `<urlset>
    <url><loc>https://lolahealth.com/</loc></url>
    <url><loc>https://lolahealth.com/collections/all</loc></url>
    <url><loc>https://lolahealth.com/products/Peak-Insights</loc></url>
    <url><loc>https://shop.lolahealth.com/products/peak-insights/</loc></url>
    <url><loc>https://lolahealth.com/products/core-health?x=1&amp;y=2</loc></url>
    <url><loc>https://evil.test/products/core-health</loc></url>
    <url><loc>https://lolahealth.com/products/a/b</loc></url>
  </urlset>`;
  assertEquals(lolaProductUrlsFromSitemap(xml), [
    "https://lolahealth.com/products/peak-insights",
    "https://lolahealth.com/products/core-health",
  ]);
  assertEquals(lolaHandle("https://lolahealth.com/blog/x"), null);
  assertEquals(lolaHandle(null), null);
});

Deno.test(
  "the one-off price is the lowest one-off offer; subscription offers are ignored",
  () => {
    const parsed = parseLolaProductPage(
      ld({
        "@type": "ProductGroup",
        name: "Peak Insights 70",
        hasVariant: [
          { "@type": "Product", offers: offer("235.00", "once") },
          { "@type": "Product", offers: offer("200.00", "once", "OutOfStock") },
          { "@type": "Product", offers: offer("180.00", "subscription") },
          {
            "@type": "Product",
            offers: { ...offer("1.00", "once"), priceCurrency: "USD" },
          },
        ],
      }),
    );
    assertEquals(parsed, {
      name: "Peak Insights 70",
      source: "json-ld",
      price: 200,
      inStock: true,
      offers: 2,
      variants: [
        { title: "", price: 235 },
        { title: "", price: 200 },
      ],
    });
  },
);

Deno.test(
  "a page without offers falls back to its single visible price",
  () => {
    const html = `${ld({ "@type": "Product", name: "Sickle Cell" })}
    <span data-testid="product-price" data-value="815.97">£815.97</span>
    <span data-testid="product-price" data-value="815.97">£815.97</span>`;
    assertEquals(parseLolaProductPage(html), {
      name: "Sickle Cell",
      inStock: null,
      offers: 0,
      variants: [],
      price: 815.97,
      source: "page-price",
    });
    // A page with collection variants never falls back to the visible price,
    // which is the selected variant and not the lowest one.
    assertEquals(
      parseLolaProductPage(
        `${ld({ "@type": "ProductGroup", name: "Panel", hasVariant: [] })}
        <span data-testid="product-price" data-value="235">£235.00</span>`,
      ),
      null,
    );
    // Two different visible prices (one-off and subscription) are ambiguous.
    assertEquals(
      parseLolaProductPage(
        `<span data-testid="product-price" data-value="235">a</span><span data-testid="product-price" data-value="225">b</span>`,
      ),
      null,
    );
    assertEquals(
      parseLolaProductPage(
        `x\\"calculated_amount\\":49.5,\\"raw\\":1,\\"currency_code\\":\\"gbp\\"`,
      )?.source,
      "product-json",
    );
    assertEquals(parseLolaProductPage("<html>no data</html>"), null);
    assertEquals(
      parseLolaProductPage('<script type="application/ld+json">{bad</script>'),
      null,
    );
  },
);

const row = (id: string, handle: string, price: number, extra = {}) => ({
  id,
  url: `https://lolahealth.com/products/${handle}`,
  test_name: handle,
  price,
  total_expected_cost: price,
  in_stock: true,
  clinic_phlebotomy_cost: 0,
  ...extra,
});
type Page = { status: number; text: string; finalUrl?: string };
const deps = (
  writes: boolean,
  pages: Record<string, string | Page>,
  previousPendingIds: string[] = [],
) => {
  const fetched: Array<{ url: string; at: number }> = [];
  const updates: Array<{ id: string; patch: Record<string, unknown> }> = [];
  const checked: string[][] = [];
  const deactivated: Array<{ id: string; reason: string }> = [];
  let clock = 0;
  return {
    fetched,
    updates,
    checked,
    deactivated,
    value: {
      fetchText: (url: string) => {
        fetched.push({ url, at: clock });
        const page = pages[url];
        if (page === undefined)
          return Promise.resolve({ status: 404, text: "", finalUrl: url });
        return Promise.resolve(
          typeof page === "string"
            ? { status: 200, text: page, finalUrl: url }
            : { finalUrl: url, ...page },
        );
      },
      sleep: (ms: number) => {
        clock += ms;
        return Promise.resolve();
      },
      now: () => clock,
      deadline: 60_000,
      rows: [
        row("a", "alpha", 100),
        row("b", "beta", 50),
        row("p", "panel", 190, {
          total_expected_cost: 235,
          clinic_phlebotomy_cost: 35,
        }),
        row("gone", "retired", 9),
        row("shaky", "shaky", 9),
      ],
      writes,
      previousPendingIds,
      update: (r: { id: string }, patch: object) => {
        updates.push({ id: r.id, patch: { ...patch } });
        return Promise.resolve(true);
      },
      checked: (ids: string[], stamp: string) => {
        assertEquals(Number.isNaN(Date.parse(stamp)), false);
        checked.push(ids);
        return Promise.resolve(true);
      },
      deactivate: (r: { id: string }, reason: string) => {
        deactivated.push({ id: r.id, reason });
        return Promise.resolve(true);
      },
    },
  };
};
const SITEMAP = `<urlset>
  <url><loc>https://lolahealth.com/products/new-one</loc></url>
  <url><loc>https://lolahealth.com/products/alpha</loc></url>
  <url><loc>https://lolahealth.com/products/beta</loc></url>
  <url><loc>https://lolahealth.com/products/panel</loc></url>
</urlset>`;
const variant = (name: string, price: string) => ({
  "@type": "Product",
  name: `Panel: ${name}`,
  offers: offer(price, "once"),
});
const PAGES: Record<string, string | Page> = {
  "https://lolahealth.com/sitemap.xml": SITEMAP,
  "https://lolahealth.com/products/alpha": ld({
    "@type": "Product",
    name: "Alpha",
    offers: offer("110.00", "once"),
  }),
  "https://lolahealth.com/products/beta": ld({
    "@type": "Product",
    name: "Beta",
    offers: offer("50.00", "once"),
  }),
  "https://lolahealth.com/products/panel": ld({
    "@type": "ProductGroup",
    name: "Panel",
    hasVariant: [
      variant("Phlebotomist for a Home Visit", "235.00"),
      variant("Book a venous draw at a clinic", "235.00"),
      variant("Arrange your own Phlebotomist", "200.00"),
      { ...variant("Subscribe", "190.00"), offers: offer("190.00", "sub6") },
    ],
  }),
  // Gone: the old address now shows the general listing page.
  "https://lolahealth.com/products/retired": {
    status: 200,
    text: "<html>listing</html>",
    finalUrl: "https://lolahealth.com/blood-tests",
  },
  // Not in the sitemap but the site is failing: inconclusive.
  "https://lolahealth.com/products/shaky": { status: 503, text: "" },
};

Deno.test("with writes off the run reports and changes nothing", async () => {
  const d = deps(false, PAGES, ["gone"]);
  const report = await runLolaPageSync(d.value);
  assertEquals([d.updates, d.checked, d.deactivated], [[], [], []]);
  assertEquals(
    {
      listed: report.products_in_sitemap,
      checked: report.rows_checked,
      matched: report.matched,
      updated: report.updated,
      unchanged: report.unchanged,
      failed: report.failed_pages,
      extra: report.not_in_catalogue_handles,
      pending: report.delisting.pending_ids,
    },
    {
      listed: 4,
      checked: 5,
      matched: 3,
      updated: 2,
      unchanged: 1,
      failed: [{ handle: "shaky", reason: "the provider's site had a fault" }],
      extra: ["new-one"],
      pending: ["gone"],
    },
  );
  // Rows the sitemap dropped first, one request at a time, 1.5 seconds apart.
  const pages = d.fetched.slice(1);
  assertEquals(
    pages.map((p) => p.url.split("/").pop()),
    ["retired", "shaky", "alpha", "beta", "panel", "new-one"],
  );
  // A sitemap product with no readable page is listed with its reason.
  assertEquals(report.new_products.skipped, [
    { handle: "new-one", reason: "the page does not exist" },
  ]);
  for (let i = 1; i < pages.length; i++)
    assertEquals((pages[i]?.at ?? 0) - (pages[i - 1]?.at ?? 0) >= 1500, true);
});

Deno.test(
  "writes refresh price, base price, stock and timestamps; fee fields only from collection variants; never a total",
  async () => {
    const d = deps(true, PAGES);
    const report = await runLolaPageSync(d.value);
    const byId = Object.fromEntries(d.updates.map((u) => [u.id, u]));
    // Lowest one-off variant. The database works the total out.
    assertEquals(
      [byId["p"]?.patch["price"], byId["p"]?.patch["base_price"]],
      [200, 200],
    );
    assertEquals(
      [
        byId["p"]?.patch["collection_fee_type"],
        byId["p"]?.patch["collection_fee_amount"],
        byId["p"]?.patch["clinic_phlebotomy_cost"],
        byId["p"]?.patch["home_phlebotomy_cost"],
        byId["p"]?.patch["policy_source_url"],
      ],
      ["self_arranged", 35, 35, 35, "https://lolahealth.com/products/panel"],
    );
    assertEquals(byId["a"]?.patch["price"], 110);
    // An unchanged row is marked as checked and nothing else is written.
    assertEquals([byId["b"], d.checked], [undefined, [["b"]]]);
    // A single-option page states no collection options: no fee field written.
    for (const update of d.updates.filter((u) => u.id !== "p"))
      assertEquals(Object.keys(update.patch as object).sort(), [
        "base_price",
        "in_stock",
        "last_validated_at",
        "price",
        "scraped_at",
      ]);
    assertEquals([report.matched, report.updated, report.unchanged], [3, 2, 1]);
    assertEquals(
      report.price_changes.map((c) => [c.handle, c.price_from, c.price_to]),
      [
        ["alpha", 100, 110],
        ["panel", 190, 200],
      ],
    );
    assertEquals(report.fee_types, { not_stated: 2, self_arranged: 1 });
  },
);

Deno.test(
  "a row gone from the sitemap and the site is pending first, deactivated on the next run",
  async () => {
    const first = deps(true, PAGES);
    const one = await runLolaPageSync(first.value);
    assertEquals(first.deactivated, []);
    assertEquals(
      one.delisting.pending.map((e) => [e.id, e.reason]),
      [["gone", "not in sitemap, its address opens a list of products"]],
    );
    const second = deps(true, PAGES, one.delisting.pending_ids);
    const two = await runLolaPageSync(second.value);
    assertEquals(second.deactivated, [
      {
        id: "gone",
        reason: "not in sitemap, its address opens a list of products",
      },
    ]);
    assertEquals(
      two.delisting.deactivated.map((e) => e.id),
      ["gone"],
    );
    assertEquals(two.delisting.pending_ids, []);
  },
);

Deno.test(
  "403, 429, 5xx and timeouts never deactivate, even when pending and off the sitemap",
  async () => {
    for (const status of [403, 429, 500, 503, 0]) {
      const d = deps(
        true,
        {
          ...PAGES,
          "https://lolahealth.com/products/retired": { status, text: "" },
        },
        ["gone", "shaky"],
      );
      const report = await runLolaPageSync(d.value);
      assertEquals(d.deactivated, [], `status ${status}`);
      assertEquals(report.delisting.pending_ids, [], `status ${status}`);
    }
    assertEquals(
      lolaGoneReason({ status: 404, finalUrl: "x" }, "x"),
      "the page does not exist",
    );
    assertEquals(
      lolaGoneReason({ status: 410, finalUrl: "x" }, "x"),
      "the page does not exist",
    );
    assertEquals(
      lolaGoneReason(
        { status: 200, finalUrl: "https://lolahealth.com/products/x" },
        "x",
      ),
      null,
    );
  },
);

Deno.test(
  "a 404 for a product the sitemap still lists is a failed page",
  async () => {
    const pages = { ...PAGES };
    delete pages["https://lolahealth.com/products/alpha"];
    const d = deps(true, pages, ["a"]);
    const report = await runLolaPageSync(d.value);
    assertEquals(d.deactivated, []);
    assertEquals(
      report.failed_pages.find((page) => page.handle === "alpha"),
      {
        handle: "alpha",
        reason: "the page does not exist, but the sitemap still lists it",
      },
    );
  },
);

Deno.test(
  "a short budget stops new requests and reports what was not reached",
  async () => {
    const d = deps(false, PAGES);
    d.value.deadline = 1600;
    const report = await runLolaPageSync(d.value);
    assertEquals([report.rows_checked, report.not_reached], [2, 3]);
  },
);

Deno.test(
  "a failed or empty sitemap reports an error and reads no pages",
  async () => {
    const none = deps(false, {});
    assertEquals(
      (await runLolaPageSync(none.value)).error,
      "the sitemap could not be read: the page does not exist",
    );
    assertEquals(none.fetched.length, 1);
    const empty = deps(false, {
      "https://lolahealth.com/sitemap.xml": "<urlset></urlset>",
    });
    assertEquals(
      (await runLolaPageSync(empty.value)).error,
      "the sitemap lists no product pages",
    );
    assertEquals(empty.fetched.length, 1);
  },
);

// ---------------------------------------------------------------------------
// New products
// ---------------------------------------------------------------------------

/** A Lola product page as the site serves it: JSON-LD plus the embedded record. */
const productPage = (o: {
  handle: string;
  title: string;
  type?: string;
  giftCard?: boolean;
  description?: string;
  section?: [string, string];
  markers?: string[];
  total?: number;
  timing?: string;
  ld?: unknown;
  record?: boolean;
  unit?: string;
  /** The shop's menu, on every page: product address and its line. */
  menu?: Array<[string, string]>;
  /** Rows of long text the record points at. */
  rows?: string;
  /** Whether each option it is sold with includes a doctor review. */
  doctor?: { options: boolean[]; shown?: boolean };
}) => {
  const typeId = "ptyp_TYPE1";
  const parts: string[] = [];
  if (o.record !== false)
    parts.push(
      JSON.stringify({
        product: {
          id: "prod_ABC123",
          title: o.title,
          subtitle: null,
          description: o.description ?? `About "${o.title}".`,
          handle: o.handle,
          is_giftcard: o.giftCard ?? false,
          discountable: true,
          thumbnail: `https://shop.lolahealth.com/api/media/file/${o.handle}.png`,
          collection_id: null,
          type_id: typeId,
        },
        type: { id: typeId, value: o.type ?? "test" },
      }),
    );
  if (o.markers)
    parts.push(
      JSON.stringify({
        heading: "What gets tested",
        unit: o.unit ?? "biomarker",
        total: o.total ?? o.markers.length,
        categories: [
          {
            key: "blood",
            title: "Blood [panel]",
            markers: o.markers.map((name, id) => ({ id, name, aliases: [] })),
          },
        ],
      }),
    );
  if (o.menu)
    parts.push(
      JSON.stringify({
        links: o.menu.map(([handle, line]) => ({
          label: handle,
          href: `/products/${handle}`,
          image: `https://shop.lolahealth.com/${handle}.png`,
          line,
          icon: "dna",
        })),
      }),
    );
  if (o.rows) parts.push(o.rows);
  if (o.doctor)
    parts.push(
      JSON.stringify({
        reviewed: o.doctor.shown
          ? [{ icon: "doctor", label: "GMC-registered doctor review" }]
          : [],
        withoutReview: [],
        doctorReviewByVariant: Object.fromEntries(
          o.doctor.options.map((review, at) => [`variant_${at}`, review]),
        ),
      }),
    );
  if (o.timing)
    parts.push(
      JSON.stringify({ source: "text", icon: "results", label: o.timing }),
    );
  const [name, href] = o.section ?? [
    "Blood tests",
    "https://lolahealth.com/blood-tests",
  ];
  const scripts = [
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: "https://lolahealth.com/",
        },
        { "@type": "ListItem", position: 2, name, item: href },
        { "@type": "ListItem", position: 3, name: o.title },
      ],
    },
    o.ld ?? {
      "@type": "Product",
      name: o.title,
      offers: offer("49.00", "once"),
    },
  ]
    .map(
      (node) =>
        `<script type="application/ld+json">${JSON.stringify(node)}</script>`,
    )
    .join("");
  // Split across two chunks, as the site does, to prove they are joined.
  const text = parts.join(",");
  const half = Math.floor(text.length / 2);
  const chunk = (value: string) =>
    `<script>self.__next_f.push([1,${JSON.stringify(value)}])</script>`;
  return `<html>${scripts}${chunk(text.slice(0, half))}${chunk(text.slice(half))}</html>`;
};

const NEW_SITEMAP = `<urlset>
  <url><loc>https://lolahealth.com/products/alpha</loc></url>
  <url><loc>https://lolahealth.com/products/apo-b</loc></url>
  <url><loc>https://lolahealth.com/products/new-panel</loc></url>
  <url><loc>https://lolahealth.com/products/gift-card-vital-check-56</loc></url>
  <url><loc>https://lolahealth.com/products/lola-health-gift-card</loc></url>
  <url><loc>https://lolahealth.com/products/brain-mri-scan</loc></url>
  <url><loc>https://lolahealth.com/products/mrcp-scan</loc></url>
  <url><loc>https://lolahealth.com/products/voucher</loc></url>
  <url><loc>https://lolahealth.com/products/body-check</loc></url>
  <url><loc>https://lolahealth.com/products/age-kit</loc></url>
  <url><loc>https://lolahealth.com/products/urine-check</loc></url>
  <url><loc>https://lolahealth.com/products/old-kit</loc></url>
</urlset>`;
const u = (handle: string) => `https://lolahealth.com/products/${handle}`;
const NEW_PAGES: Record<string, string | Page> = {
  "https://lolahealth.com/sitemap.xml": NEW_SITEMAP,
  [u("alpha")]: PAGES[u("alpha")] as string,
  // An add-on blood test with one marker and no stated turnaround.
  [u("apo-b")]: productPage({
    handle: "apo-b",
    title: "Apolipoprotein B",
    type: "add_on",
    markers: ["Apolipoprotein B"],
  }),
  // A panel with collection variants, a marker list and a stated turnaround.
  [u("new-panel")]: productPage({
    handle: "new-panel",
    title: "New Panel 3",
    markers: ["Ferritin", "Folate", "Vitamin D"],
    timing: "Results in 2 working days",
    ld: {
      "@type": "ProductGroup",
      name: "New Panel 3",
      hasVariant: [
        variant("Phlebotomist for a Home Visit", "135.00"),
        variant("Book a venous draw at a clinic", "135.00"),
        variant("Arrange your own Phlebotomist", "100.00"),
        { ...variant("Subscribe", "90.00"), offers: offer("90.00", "sub6") },
      ],
    },
  }),
  // A gift card whose address does not say so: the page record does.
  [u("voucher")]: productPage({
    handle: "voucher",
    title: "Present",
    type: "gift_card",
    giftCard: true,
    section: ["Tests and kits", "https://lolahealth.com/collections/all"],
  }),
  // A scan whose address does not say so: no product record, Scans section.
  [u("body-check")]: productPage({
    handle: "body-check",
    title: "Body Check",
    record: false,
    section: ["Scans", "https://lolahealth.com/scans"],
  }),
  [u("age-kit")]: productPage({
    handle: "age-kit",
    title: "Age Kit",
    type: "biological_age",
    section: ["Biological age", "https://lolahealth.com/biological-age"],
  }),
  [u("urine-check")]: productPage({
    handle: "urine-check",
    title: "Urine Check",
    section: ["Tests and kits", "https://lolahealth.com/collections/all"],
  }),
  // Would be eligible, but its stored row is inactive.
  [u("old-kit")]: productPage({ handle: "old-kit", title: "Old Kit" }),
};
const newDeps = (writes: boolean) => {
  const d = deps(writes, NEW_PAGES);
  const inserted: LolaNewRow[] = [];
  return {
    ...d,
    inserted,
    value: {
      ...d.value,
      rows: [row("a", "alpha", 110)],
      inactiveRows: [{ id: "off", url: u("old-kit"), test_name: "Old Kit" }],
      insert: (r: LolaNewRow) => {
        inserted.push(r);
        return Promise.resolve(true);
      },
    },
  };
};

Deno.test(
  "eligible new blood tests are added; gift cards and MRI scans never are",
  async () => {
    const d = newDeps(true);
    const report = await runLolaPageSync(d.value);
    assertEquals(
      d.inserted.map((r) => r.provider_test_id),
      ["apo-b", "new-panel"],
    );
    const fresh = report.new_products;
    assertEquals(
      fresh.added.map((e) => [
        e.handle,
        e.test_name,
        e.price,
        e.is_addon,
        e.biomarkers,
      ]),
      [
        ["apo-b", "Apolipoprotein B", 49, true, 1],
        ["new-panel", "New Panel 3", 100, false, 3],
      ],
    );
    // Two gift cards and two scans are excluded by address, with no request.
    assertEquals([fresh.gift_cards, fresh.mri_scans], [2, 2]);
    const requested = d.fetched.map((f) => f.url.split("/").pop());
    for (const handle of [
      "gift-card-vital-check-56",
      "lola-health-gift-card",
      "brain-mri-scan",
      "mrcp-scan",
    ])
      assertEquals(requested.includes(handle), false, handle);
    assertEquals(fresh.skipped, [
      { handle: "voucher", reason: "gift card" },
      { handle: "body-check", reason: "no product record on the page" },
      {
        handle: "age-kit",
        reason: 'product type "biological_age" is not a blood test type',
      },
      {
        handle: "urine-check",
        reason: 'listed under "Tests and kits", not Blood tests',
      },
    ]);
    // The switched-off kit is on sale again: read last, never added, and a
    // person is told.
    assertEquals(requested.at(-1), "old-kit");
    assertEquals(fresh.inactive_in_catalogue, ["old-kit"]);
    assertEquals(
      report.review_items.filter((item) => item.kind === "listing"),
      [
        {
          kind: "listing",
          message:
            "On sale at the provider, but switched off here. The sync leaves it off.",
          url: u("old-kit"),
          test_id: "off",
          test_name: "Old Kit",
        },
      ],
    );
    assertEquals(report.failed_pages, []);
    // Stored rows are read before any new product, still 1.5 seconds apart.
    assertEquals(requested.slice(1, 3), ["alpha", "apo-b"]);
    const pages = d.fetched.slice(1);
    for (let i = 1; i < pages.length; i++)
      assertEquals((pages[i]?.at ?? 0) - (pages[i - 1]?.at ?? 0) >= 1500, true);
  },
);

Deno.test("a new row carries only what the page states", async () => {
  const d = newDeps(true);
  await runLolaPageSync(d.value);
  const [addOn, panel] = d.inserted;
  assertEquals(
    {
      id: addOn?.provider_test_id,
      url: addOn?.url,
      addon: addOn?.is_addon,
      price: [
        addOn?.price,
        addOn?.["base_price"],
        "total_expected_cost" in addOn!,
      ],
      fees: [
        addOn?.["clinic_phlebotomy_cost"],
        addOn?.["home_phlebotomy_cost"],
      ],
      markers: [
        addOn?.["biomarker_count"],
        addOn?.["biomarkers_list"],
        addOn?.["biomarkers_not_stated"],
      ],
      turnaround: [
        addOn?.["turnaround_unit"],
        addOn?.["turnaround_not_stated"],
        addOn?.["turnaround_raw"],
      ],
      description: [
        addOn?.["description"],
        addOn?.["description_scraped"],
        addOn?.["description_source"],
      ],
      status: addOn?.["data_status"],
      image: addOn?.["image_url"],
    },
    {
      id: "apo-b",
      url: u("apo-b"),
      addon: true,
      price: [49, 49, false],
      // Its page states no draw cost, and 0 would say it is included.
      fees: [null, null],
      markers: [1, ["Apolipoprotein B"], false],
      // No turnaround on the page: flagged, never defaulted.
      turnaround: ["not_stated", true, null],
      description: [
        'About "Apolipoprotein B".',
        'About "Apolipoprotein B".',
        "scraped_verbatim",
      ],
      status: "partial",
      image: "https://shop.lolahealth.com/api/media/file/apo-b.png",
    },
  );
  assertEquals(
    {
      // Lowest one-off variant, never the subscription; fees from the variants.
      price: panel?.price,
      fee: [panel?.["collection_fee_type"], panel?.["collection_fee_amount"]],
      fees: [
        panel?.["clinic_phlebotomy_cost"],
        panel?.["home_phlebotomy_cost"],
      ],
      flags: [
        panel?.["clinic_visit_available"],
        panel?.["home_phlebotomy_option"],
        panel?.["home_kit_available"],
      ],
      turnaround: [
        panel?.["turnaround_raw"],
        panel?.["turnaround_days_text"],
        panel?.["turnaround_days"],
        panel?.["turnaround_unit"],
      ],
      addon: panel?.is_addon,
      status: panel?.["data_status"],
    },
    {
      price: 100,
      fee: ["self_arranged", 35],
      fees: [35, 35],
      flags: [true, true, false],
      turnaround: ["Results in 2 working days", "2 working days", 2, "days"],
      addon: false,
      status: "complete",
    },
  );
  for (const r of d.inserted) {
    for (const key of ["lab_ukas_accredited", "category"])
      assertEquals(key in r, false, key);
    // These pages say nothing about a review: stored as not stated, never
    // left to a column default.
    assertEquals(r["gp_review_included"], null);
  }
  // A single-option add-on states no collection options: no fee type.
  assertEquals("collection_fee_type" in (addOn ?? {}), false);
});

Deno.test(
  "with writes off eligible tests are reported, not inserted",
  async () => {
    const d = newDeps(false);
    const report = await runLolaPageSync(d.value);
    assertEquals(d.inserted, []);
    assertEquals(report.new_products.added, []);
    assertEquals(
      report.new_products.eligible.map((e) => e.handle),
      ["apo-b", "new-panel"],
    );
  },
);

Deno.test(
  "a marker list that disagrees with the advertised count is not stored",
  () => {
    const html = productPage({
      handle: "big-panel",
      title: "Big Panel",
      markers: ["A", "B"],
      total: 5,
    });
    const facts = parseLolaProductFacts(html, "big-panel");
    assertEquals([facts?.markerTotal, facts?.markers], [5, ["A", "B"]]);
    // Another product's record on the same page is never read.
    assertEquals(parseLolaProductFacts(html, "other"), null);
  },
);

Deno.test(
  "gift cards and scans are recognised by address, title and record",
  () => {
    assertEquals(
      [
        "gift-card-truage",
        "lola-health-gift-card",
        "GIFT CARD (TruAge)",
        "full-body-mri-scan",
        "mrcp-scan",
        "Brain MRI Scan",
        "ferritin",
        "arthritis-screen",
        "Vital Check 56",
      ].map((text) => lolaExcludedKind(text)),
      [
        "gift card",
        "gift card",
        "gift card",
        "MRI scan",
        "MRI scan",
        "MRI scan",
        null,
        null,
        null,
      ],
    );
    const facts = parseLolaProductFacts(
      productPage({ handle: "x", title: "X" }),
      "x",
    );
    assertEquals(lolaNewProductBlock("x", facts), null);
    assertEquals(lolaNewProductBlock("x-mri-scan", facts), "MRI scan");
    assertEquals(
      lolaNewProductBlock("x", null),
      "no product record on the page",
    );
    assertEquals(
      lolaNewProductBlock("x", facts && { ...facts, title: "Gift Card" }),
      "gift card",
    );
    assertEquals(
      lolaNewProductBlock("x", facts && { ...facts, type: null }),
      'product type "not stated" is not a blood test type',
    );
  },
);

Deno.test("no more than the per-run cap of new pages is read", async () => {
  const handles = Array.from({ length: 34 }, (_, i) => `fresh-${i}`);
  const d = deps(true, {
    "https://lolahealth.com/sitemap.xml": `<urlset>${handles
      .map((h) => `<url><loc>${u(h)}</loc></url>`)
      .join("")}</urlset>`,
  });
  d.value.rows = [];
  d.value.deadline = 10_000_000;
  const report = await runLolaPageSync(d.value);
  assertEquals(
    [report.new_products.pages_read, report.new_products.not_reached],
    [30, 4],
  );
});

Deno.test(
  "a new row takes its category from a confirmed section mapping only",
  async () => {
    const section = { name: "Blood tests", path: "/blood-tests" };
    assertEquals(
      [
        lolaCategoryFor(section, {
          "blood-tests": {
            canonical_category: "general-health",
            needs_review: false,
          },
        }),
        // A mapping still marked for review does not decide a category.
        lolaCategoryFor(section, {
          "blood-tests": {
            canonical_category: "general-health",
            needs_review: true,
          },
        }),
        lolaCategoryFor(section, {
          thyroid: { canonical_category: "thyroid", needs_review: false },
        }),
        lolaCategoryFor(section, undefined),
        lolaCategoryFor(null, {}),
      ],
      ["general-health", null, null, null, null],
    );

    const mapped = newDeps(true);
    const withMap = await runLolaPageSync({
      ...mapped.value,
      categoryMap: {
        "blood-tests": {
          canonical_category: "general-health",
          needs_review: false,
        },
      },
    });
    assertEquals(
      mapped.inserted.map((r) => [
        r["source_section"],
        r["canonical_category"],
        r["category"],
      ]),
      [
        ["blood-tests", "general-health", "Blood tests"],
        ["blood-tests", "general-health", "Blood tests"],
      ],
    );
    assertEquals(withMap.new_products.category_review, []);
    assertEquals(
      withMap.new_products.added.map((e) => e.category),
      ["general-health", "general-health"],
    );

    // No mapping: the row is added without a category and flagged for review.
    const unmapped = newDeps(true);
    const flagged = await runLolaPageSync({
      ...unmapped.value,
      categoryMap: {
        thyroid: { canonical_category: "thyroid", needs_review: false },
      },
    });
    assertEquals(
      unmapped.inserted.map((r) => [
        r["source_section"],
        "canonical_category" in r,
        "category" in r,
      ]),
      [
        ["blood-tests", false, false],
        ["blood-tests", false, false],
      ],
    );
    assertEquals(flagged.new_products.category_review, ["apo-b", "new-panel"]);
    assertEquals(
      flagged.review_items.filter((item) => item.kind === "category").length,
      2,
    );
  },
);

const v = (title: string, price: number) => ({ title, price });
const stored = (extra: Record<string, unknown> = {}) => ({
  ...row("x", "x", 100),
  ...extra,
});

Deno.test(
  "collection fee rule: self-arranged, fixed, kit and single-option pages",
  () => {
    // Self-arranged offered: free that way, or the cheapest paid draw.
    assertEquals(
      lolaStoredRowFee(stored(), [
        v("Phlebotomist for a Home Visit", 250),
        v("Book a venous draw at a clinic", 235),
        v("Arrange your own Phlebotomist", 200),
      ]),
      {
        home_kit_available: false,
        clinic_visit_available: true,
        home_phlebotomy_option: true,
        collection_fee_type: "self_arranged",
        collection_fee_amount: 35,
        clinic_phlebotomy_cost: 35,
        home_phlebotomy_cost: 50,
      },
    );
    // No self-arranged option and no kit: the draw is a fixed extra.
    assertEquals(
      lolaStoredRowFee(stored(), [
        v("Standard", 100),
        v("Book a venous draw at a clinic", 135),
      ]),
      {
        home_kit_available: false,
        clinic_visit_available: true,
        home_phlebotomy_option: false,
        collection_fee_type: "fixed",
        collection_fee_amount: 35,
        clinic_phlebotomy_cost: 35,
        // Not sold, so not stated. 0 would say it is included.
        home_phlebotomy_cost: null,
      },
    );
    // A self-collection kit needs no draw, even when a paid draw is offered.
    assertEquals(
      lolaStoredRowFee(stored(), [
        v("Blood Health 6: Finger prick", 89),
        v("Blood Health 6: AutoDraw", 89),
        // The names Lola has used since December 2026.
        v("Blood Health 6: Home visit", 134),
        v("Blood Health 6: At a clinic", 124),
      ]),
      {
        home_kit_available: true,
        clinic_visit_available: true,
        home_phlebotomy_option: true,
        collection_fee_type: "none",
        collection_fee_amount: 0,
        clinic_phlebotomy_cost: 35,
        home_phlebotomy_cost: 45,
      },
    );
    // Options with names we do not know prove nothing about a draw.
    assertEquals(
      lolaStoredRowFee(stored(), [v("Standard", 100), v("Large", 135)]),
      null,
    );
    // Draw routes only, none costing more than the listed price.
    assertEquals(
      lolaStoredRowFee(stored(), [
        v("Phlebotomist for a Home Visit", 100),
        v("Book a venous draw at a clinic", 100),
      ])?.collection_fee_type,
      "none",
    );
    // Single-option page: a stored kit with no draw route is "none"...
    assertEquals(
      lolaStoredRowFee(
        stored({ home_kit_available: true, clinic_visit_available: false }),
        [],
      ),
      { collection_fee_type: "none", collection_fee_amount: 0 },
    );
    // ...and a venous test is left as stored: the page states no options.
    assertEquals(
      lolaStoredRowFee(stored({ clinic_visit_available: true }), []),
      null,
    );
  },
);

const storedPanel = row("p", "panel", 200, {
  collection_fee_type: "self_arranged",
  collection_fee_amount: 35,
  clinic_phlebotomy_cost: 35,
  home_phlebotomy_cost: 35,
  home_kit_available: false,
  clinic_visit_available: true,
  home_phlebotomy_option: true,
});

Deno.test(
  "a stored total that differs from the page's sum is the database's business",
  async () => {
    // The old sync compared its own total and rewrote such a row for ever.
    for (const extra of [
      { total_expected_cost: 999 },
      { clinical_review_type: "gp_included", clinical_review_fee: 20 },
    ]) {
      const d = deps(true, PAGES);
      d.value.rows = [{ ...storedPanel, ...extra }];
      const report = await runLolaPageSync(d.value);
      assertEquals([d.updates, d.checked], [[], [["p"]]]);
      assertEquals([report.updated, report.unchanged], [0, 1]);
    }
  },
);

Deno.test(
  "unchanged tests are marked 25 at a time, and a refusal is a failed page",
  async () => {
    const many = Array.from({ length: 60 }, (_, i) => row(`${i}`, `t${i}`, 50));
    const page = ld({ "@type": "Product", offers: offer("50.00", "once") });
    const d = deps(true, {
      "https://lolahealth.com/sitemap.xml": many
        .map(({ url }) => `<loc>${url}</loc>`)
        .join(""),
      ...Object.fromEntries(many.map(({ url }) => [url, page])),
    });
    d.value.rows = many;
    d.value.deadline = Infinity;
    const report = await runLolaPageSync(d.value);
    assertEquals(
      d.checked.map((ids) => ids.length),
      [25, 25, 10],
    );
    assertEquals([report.updated, report.unchanged], [0, 60]);
    d.value.checked = () => Promise.resolve(false);
    assertEquals((await runLolaPageSync(d.value)).pages_failed, 60);
  },
);

Deno.test(
  "a product page without a price is not for sale; one we cannot read has failed",
  async () => {
    const url = "https://lolahealth.com/products/";
    const record = `<script>self.__next_f.push([1,${JSON.stringify(
      '{"id":"prod_1","title":"Alpha","subtitle":null,"description":null,"handle":"alpha","is_giftcard":false}',
    )}])</script>`;
    const d = deps(true, {
      ...PAGES,
      [`${url}alpha`]: record,
      [`${url}beta`]: "<html>Something else</html>",
    });
    const report = await runLolaPageSync(d.value);
    assertEquals(
      report.without_price.map((entry) => entry.id),
      ["a"],
    );
    assertEquals(
      report.failed_pages.find((entry) => entry.handle === "beta")?.reason,
      "no one-off price found",
    );
  },
);

/** A stored Lola test whose description is what its page says. */
const described = (handle: string, words: string, extra = {}) =>
  row(handle, handle, 49, {
    description: words,
    description_scraped: words,
    description_source: "scraped_verbatim",
    turnaround_unit: "not_stated",
    turnaround_not_stated: true,
    ...extra,
  });
const lolaSitemap = (...handles: string[]) =>
  handles.map((handle) => `<loc>${u(handle)}</loc>`).join("");

Deno.test(
  "a clinician review is what Lola's product record states, for this run's quarter",
  async () => {
    const words = {
      kept: "Your doctor's review accompanies your result with the clinical interpretation.",
      // Lola's own words on its TruAge tests.
      no: "The report is a wellness readout, and it does not include a doctor review.",
      silent: "Measures 12 markers of heart health.",
      later: "Measures 12 markers of liver health.",
    };
    const handles = Object.keys(words) as Array<keyof typeof words>;
    const d = deps(true, {
      "https://lolahealth.com/sitemap.xml": lolaSitemap(...handles),
      ...Object.fromEntries(
        handles.map((handle) => [
          u(handle),
          productPage({ handle, title: handle, description: words[handle] }),
        ]),
      ),
    });
    d.value.rows = handles.map((handle) =>
      described(handle, words[handle], { gp_review_included: true }),
    );
    // "later" belongs to another quarter: its record is not read in this run.
    Object.assign(d.value, {
      compare: {
        wants: (handle: string) => handle !== "later",
        run: () => ({}),
      },
    });
    const report = await runLolaPageSync(d.value);
    assertEquals(
      d.updates.map(({ id, patch }) => [id, patch["gp_review_included"]]),
      [
        ["no", false],
        ["silent", null],
      ],
    );
    // Only what differs is written.
    assertEquals(
      d.updates.every(({ patch }) => !("description" in patch)),
      true,
    );
    // "silent" is marked with the others: its review goes once every page is read.
    assertEquals(d.checked, [["kept", "silent", "later"]]);
    assertEquals([report.updated, report.unchanged], [2, 2]);
  },
);

Deno.test(
  "a stored Lola description follows the product record: rewritten, removed, or left",
  async () => {
    const record = (handle: string, description: string | null) =>
      `<script type="application/ld+json">${JSON.stringify({
        "@type": "Product",
        name: handle,
        offers: offer("49.00", "once"),
      })}</script><script>self.__next_f.push([1,${JSON.stringify(
        JSON.stringify({
          id: "prod_1",
          title: handle,
          subtitle: null,
          description,
          handle,
          is_giftcard: false,
        }),
      )}])</script>`;
    const d = deps(true, {
      "https://lolahealth.com/sitemap.xml": lolaSitemap(
        "same",
        "edited",
        "gone",
        "norecord",
      ),
      [u("same")]: record("same", "Checks iron &amp; ferritin."),
      [u("edited")]: record("edited", "Lola's new words about this test."),
      [u("gone")]: record("gone", null),
      // A page with a price and no product record states nothing.
      [u("norecord")]: ld({
        "@type": "Product",
        offers: offer("49.00", "once"),
      }),
    });
    d.value.rows = [
      described("same", "Checks iron & ferritin."),
      described("edited", "Lola's old words about this test."),
      // A placeholder nobody at Lola wrote.
      described("gone", "gone from Lola Health."),
      described("norecord", "Kept, because the page could not say otherwise."),
    ];
    Object.assign(d.value, {
      compare: { wants: () => true, run: () => ({}) },
    });
    const report = await runLolaPageSync(d.value);
    assertEquals(
      d.updates.map(({ id, patch }) => [
        id,
        patch["description"],
        patch["description_scraped"],
        patch["description_source"],
        typeof patch["description_generated_at"],
      ]),
      [
        [
          "edited",
          "Lola's new words about this test.",
          "Lola's new words about this test.",
          undefined,
          "string",
        ],
        ["gone", null, null, null, "object"],
      ],
    );
    assertEquals(d.checked, [["same", "gone", "norecord"]]);
    assertEquals(report.without_description, 1);
    assertEquals(
      report.review_items.map((item) => [item.test_id, item.message]),
      [
        [
          "gone",
          "The provider gives no description of this test, so the stored one was removed.",
        ],
      ],
    );
  },
);

Deno.test(
  "a new Lola test states its review, or that none is stated",
  async () => {
    const facts = (description: string | null) => ({
      title: "T",
      description,
      isGiftCard: false,
      type: "test",
      section: null,
      imageUrl: null,
      markerTotal: null,
      menuTotal: null,
      markers: [],
      turnaround: null,
      doctorReview: null,
    });
    const price = {
      name: "T",
      price: 49,
      inStock: true,
      offers: 1,
      variants: [],
      source: "json-ld" as const,
    };
    const built = (description: string | null) =>
      buildLolaNewRow("t", facts(description), price, "2026-12-31T00:00:00Z")[
        "gp_review_included"
      ];
    assertEquals(
      [
        built("Your doctor's review accompanies your result."),
        built("It does not include a doctor review."),
        built("Measures 12 markers."),
        built(null),
      ],
      [true, false, null, null],
    );
  },
);

Deno.test(
  "a stored Lola was price is removed: its offers hold one price each",
  async () => {
    const d = deps(true, PAGES);
    d.value.rows = [
      row("p", "panel", 200, {
        collection_fee_type: "self_arranged",
        collection_fee_amount: 35,
        clinic_phlebotomy_cost: 35,
        home_phlebotomy_cost: 35,
        home_kit_available: false,
        clinic_visit_available: true,
        home_phlebotomy_option: true,
        original_price: 249,
        was_price: 249,
      }),
      // Another test, with nothing to remove, is only marked as checked.
      row("b", "beta", 50),
    ];
    const report = await runLolaPageSync(d.value);
    const panel = d.updates.find(({ id }) => id === "p")?.patch ?? {};
    assertEquals(
      [panel["original_price"], panel["was_price"], panel["price"]],
      [null, null, 200],
    );
    assertEquals(
      d.updates.map(({ id }) => id),
      ["p"],
    );
    assertEquals(d.checked, [["b"]]);
    assertEquals([report.updated, report.unchanged], [1, 1]);
  },
);

Deno.test(
  "a renamed Lola test is handed on in its quarter and counts as updated",
  async () => {
    const pageOf = (handle: string, title: string) =>
      productPage({ handle, title, description: "Lola's own words." });
    const d = deps(true, {
      "https://lolahealth.com/sitemap.xml": lolaSitemap("due", "same", "later"),
      [u("due")]: pageOf("due", "Vital Check 56"),
      [u("same")]: pageOf("same", "same"),
      [u("later")]: pageOf("later", "Another name"),
    });
    d.value.rows = ["due", "same", "later"].map((handle) =>
      described(handle, "Lola's own words."),
    );
    const asked: string[][] = [];
    Object.assign(d.value, {
      compare: {
        wants: (handle: string) => handle !== "later",
        run: () => ({}),
      },
      rename: (r: { id: string }, title: string, url: string) => {
        asked.push([r.id, title, url]);
        return Promise.resolve(
          title === r.id ? null : { test_id: r.id, from: r.id, to: title },
        );
      },
    });
    const report = await runLolaPageSync(d.value);
    assertEquals(asked, [
      ["due", "Vital Check 56", u("due")],
      ["same", "same", u("same")],
    ]);
    assertEquals(report.renamed, [
      { test_id: "due", from: "due", to: "Vital Check 56" },
    ]);
    assertEquals([report.updated, report.unchanged], [1, 2]);
  },
);

const MENU: Array<[string, string]> = [
  ["trudiagnostic-truage-test", "69 markers"],
  ["truage-truhealth", "173 markers"],
  ["truhealth", "113 markers"],
];
const markersOf = (page: Parameters<typeof productPage>[0]) =>
  lolaPublishedMarkers(parseLolaProductFacts(productPage(page), page.handle));

Deno.test(
  "a kit whose page itemises nothing takes the number the shop's menu gives it",
  () => {
    for (const [handle, line] of MENU) {
      const published = markersOf({ handle, title: handle, menu: MENU });
      assertEquals(
        [published.list, published.count, published.namesNone],
        [null, Number.parseInt(line), true],
      );
    }
    // Another product's number is never taken, nor a menu line that is no count.
    for (const menu of [MENU, [["iron", "From £49"]] as typeof MENU, []])
      assertEquals(
        markersOf({ handle: "iron", title: "Iron", menu }).count,
        null,
      );
    // A page with its own list keeps to it.
    const own = markersOf({
      handle: "truhealth",
      title: "TruHealth",
      markers: ["LDL", "ApoB"],
      menu: MENU,
    });
    assertEquals([own.list, own.count], [["LDL", "ApoB"], 2]);
    // The kits count measures. A list is used when it adds up to its number.
    const measures = (total: number) =>
      markersOf({
        handle: "truhealth",
        title: "TruHealth",
        markers: ["LDL", "ApoB"],
        unit: "measure",
        total,
        menu: MENU,
      });
    assertEquals(measures(2).list, ["LDL", "ApoB"]);
    assertEquals(
      [measures(3).list, measures(3).count, measures(3).namesNone],
      [null, 3, undefined],
    );
  },
);

Deno.test("a long Lola description is read where the page keeps it", () => {
  const words = `Reads the markers’ levels, £ and all. ${"More words. ".repeat(90)}End.`;
  // Its length is in bytes, and "£" is two of them.
  const size = new TextEncoder().encode(words).length.toString(16);
  const facts = (description: string, rows?: string) =>
    parseLolaProductFacts(
      productPage({ handle: "kit", title: "Kit", description, rows }),
      "kit",
    );
  assertEquals(
    facts("$3a", `\n13a:T3,abc3a:T${size},${words}4b:{"x":1}`)?.description,
    words,
  );
  // A reference to nothing: the page could not be read, which removes nothing.
  assertEquals(facts("$3a"), null);
  // The site writes a text that starts with a dollar sign twice over.
  assertEquals(
    facts("$$5 off is not a price here.")?.description,
    "$5 off is not a price here.",
  );
});

Deno.test(
  "a Lola result time is what the page states, never an assumed one",
  async () => {
    const assumed = {
      turnaround_days_text: "2 working days",
      turnaround_raw: null,
      turnaround_unit: "not_stated",
      turnaround_not_stated: false,
    };
    const said = {
      ...assumed,
      turnaround_raw: "Results in 2 working days",
      turnaround_days: 2,
      turnaround_hours: 48,
      turnaround_unit: "days",
    };
    const titles = {
      // An add-on: its page states no time (Albumin, 28/12/2026).
      albumin: undefined,
      // Our typed rule said 24-48 hours.
      urinalysis: "Results in 2 working days",
      same: "Results in 2 working days",
      sickle: "Results in about 35 working days",
      unread: undefined,
    } as const;
    const handles = Object.keys(titles) as Array<keyof typeof titles>;
    const words = "The words of its page.";
    const d = deps(true, {
      "https://lolahealth.com/sitemap.xml": lolaSitemap(...handles),
      ...Object.fromEntries(
        handles.map((handle) => [
          u(handle),
          productPage({
            handle,
            title: handle,
            description: words,
            ...(titles[handle] ? { timing: titles[handle] } : {}),
          }),
        ]),
      ),
      // Another quarter's page would also say nothing.
    });
    d.value.rows = [
      described("albumin", words, assumed),
      described("urinalysis", words, {
        ...assumed,
        turnaround_days_text: "24-48 hours",
      }),
      described("same", words, said),
      described("sickle", words, assumed),
      described("unread", words, assumed),
    ];
    Object.assign(d.value, {
      compare: {
        wants: (handle: string) => handle !== "unread",
        run: () => ({}),
      },
    });
    await runLolaPageSync(d.value);
    const written = Object.fromEntries(
      d.updates.map(({ id, patch }) => [id, patch]),
    );
    assertEquals(Object.keys(written), ["urinalysis", "sickle", "albumin"]);
    assertEquals(
      [
        written["albumin"]?.["turnaround_days_text"],
        written["albumin"]?.["turnaround_not_stated"],
      ],
      [null, true],
    );
    assertEquals(
      [
        written["urinalysis"]?.["turnaround_days_text"],
        written["urinalysis"]?.["turnaround_days"],
        written["urinalysis"]?.["turnaround_unit"],
      ],
      ["2 working days", 2, "days"],
    );
    assertEquals(
      [
        written["sickle"]?.["turnaround_days_text"],
        written["sickle"]?.["turnaround_days"],
      ],
      ["about 35 working days", 35],
    );
    // A second run with what was written changes nothing.
    d.value.rows = d.value.rows.map((stored) => ({
      ...stored,
      ...written[stored.id],
    }));
    d.updates.length = 0;
    await runLolaPageSync(d.value);
    assertEquals(d.updates, []);
  },
);

Deno.test(
  "a doctor review is the one Lola's page shows for its options",
  () => {
    const read = (
      doctor?: { options: boolean[]; shown?: boolean },
      words = "",
    ) =>
      lolaStatedColumns(
        parseLolaProductFacts(
          productPage({
            handle: "x",
            title: "X",
            description: words || "Six markers.",
            ...(doctor ? { doctor } : {}),
          }),
          "x",
        )!,
      ).gp_review_included;
    // The shape of 12 of the 16 pages saved on 28/12/2026.
    assertEquals(read({ options: [true, true, true], shown: true }), true);
    // An add-on's page answers true and shows no review anywhere.
    assertEquals(read({ options: [true] }), null);
    assertEquals(read({ options: [false, false], shown: true }), false);
    assertEquals(read({ options: [true, false], shown: true }), null);
    assertEquals(read(), null);
    assertEquals(
      read(
        { options: [true], shown: true },
        "It does not include a doctor review.",
      ),
      false,
    );
  },
);

Deno.test(
  "an address that opens another product is that product's price, never this test's",
  async () => {
    const d = deps(
      true,
      {
        // "other" and "same" left the sitemap: their addresses open new ones.
        "https://lolahealth.com/sitemap.xml": lolaSitemap("kept", "same-new"),
        [u("kept")]: productPage({ handle: "kept", title: "kept" }),
        [u("other")]: {
          status: 200,
          text: productPage({ handle: "kept", title: "kept" }),
          finalUrl: u("kept"),
        },
        [u("same")]: {
          status: 200,
          text: productPage({ handle: "same-new", title: "Same" }),
          finalUrl: u("same-new"),
        },
      },
      ["other"],
    );
    d.value.rows = [
      row("kept", "kept", 49),
      row("other", "other", 300),
      row("same", "same", 40),
    ];
    const inserted: string[] = [];
    Object.assign(d.value, {
      insert: (added: LolaNewRow) => {
        inserted.push(added.url);
        return Promise.resolve(true);
      },
    });
    const report = await runLolaPageSync(d.value);
    assertEquals(
      d.updates.map(({ id, patch }) => [id, patch["price"], patch["url"]]),
      [["same", 49, u("same-new")]],
    );
    // Gone on two runs, like any address that is no longer its own page.
    assertEquals(d.deactivated, [
      {
        id: "other",
        reason: "not in sitemap, its address opens another product",
      },
    ]);
    // The new address is the listed test, so it is not added beside it.
    assertEquals(inserted, []);
    assertEquals(report.pages_failed, 0);
    assertEquals(
      report.review_items.map((item) => [item.test_id, item.url]),
      [["same", u("same-new")]],
    );
  },
);

Deno.test(
  "records that all lose a fact at once empty none; add-ons never state a time",
  async () => {
    const handles = ["a", "b", "c", "d", "e"];
    const held = {
      turnaround_days_text: "2 working days",
      turnaround_raw: "Results in 2 working days",
      turnaround_days: 2,
      turnaround_hours: 48,
      turnaround_unit: "days",
      turnaround_not_stated: false,
    };
    const go = async (type: string) => {
      const d = deps(true, {
        "https://lolahealth.com/sitemap.xml": lolaSitemap(...handles),
        ...Object.fromEntries(
          handles.map((handle) => [
            u(handle),
            productPage({ handle, title: handle, description: "Words.", type }),
          ]),
        ),
      });
      d.value.rows = handles.map((handle) => described(handle, "Words.", held));
      Object.assign(d.value, {
        compare: { wants: () => true, run: () => ({}) },
      });
      return { d, report: await runLolaPageSync(d.value) };
    };
    const tests = await go("test");
    assertEquals(tests.d.updates, []);
    assertEquals(tests.report.doubts, [
      "5 of 5 pages no longer state the result time: their format may have changed, so none was removed",
    ]);
    assertEquals([tests.report.updated, tests.report.unchanged], [0, 5]);
    // The time stored for an add-on was assumed, and its page states none.
    const addOns = await go("add_on");
    assertEquals(
      addOns.d.updates.map(({ patch }) => [
        patch["price"],
        patch["turnaround_days_text"],
      ]),
      handles.map(() => [49, null]),
    );
    assertEquals(addOns.report.doubts, []);
    assertEquals([addOns.report.updated, addOns.report.unchanged], [5, 0]);
  },
);

Deno.test(
  "prices in another unit are not written, and the report claims no move",
  async () => {
    // More than one group of writes, so nothing may leave before the verdict.
    const ids = Array.from({ length: 30 }, (_, i) => `t-${i}`);
    const report = async (price: string) => {
      const pages = {
        "https://lolahealth.com/sitemap.xml": lolaSitemap(...ids, "new-one"),
        ...Object.fromEntries(
          [...ids, "new-one"].map((id) => [
            u(id),
            ld({ "@type": "Product", name: id, offers: offer(price, "once") }),
          ]),
        ),
      };
      const d = deps(true, pages);
      const done = await runLolaPageSync({
        ...d.value,
        deadline: 300_000,
        rows: ids.map((id) => row(id, id, 49)),
      });
      return { ...d, done };
    };
    const pence = await report("4900.00");
    assertEquals([pence.updates, pence.checked], [[], []]);
    assertEquals(
      [pence.done.updated, pence.done.price_changes, pence.done.review_items],
      [0, [], []],
    );
    assertEquals(pence.done.doubts, [
      "30 of 30 prices are over 3 times higher or lower than the ones we hold: their format may have changed, so no price was written and no test was added",
    ]);
    assertEquals(pence.done.new_products.pages_read, 0);
    const sale = await report("24.50");
    assertEquals([sale.updates.length, sale.done.doubts], [30, []]);
  },
);

Deno.test(
  "a new product waits when no listed page was read to check its price",
  async () => {
    const added = async (held: number) => {
      const d = newDeps(true);
      const report = await runLolaPageSync({
        ...d.value,
        deadline: 300_000,
        rows: [1, 2, 3, 4].map((n) => row(`x${n}`, `gone-${n}`, held + n)),
      });
      return [
        d.inserted.map((r) => r.provider_test_id),
        report.review_items.filter(({ kind }) => kind === "price").length,
      ];
    };
    // Every price held is under 20 pounds: 100 may be in another unit.
    assertEquals(await added(13), [["apo-b"], 1]);
    assertEquals(await added(40), [["apo-b", "new-panel"], 0]);
  },
);

Deno.test(
  "one absurd Lola price is not written, and the report says why",
  async () => {
    const ids = ["a", "b", "c", "d"];
    const d = deps(true, {
      "https://lolahealth.com/sitemap.xml": lolaSitemap(...ids),
      ...Object.fromEntries(
        ids.map((id) => [
          u(id),
          ld({
            "@type": "Product",
            name: id,
            offers: offer(id === "b" ? "4900.00" : "45.00", "once"),
          }),
        ]),
      ),
    });
    const report = await runLolaPageSync({
      ...d.value,
      rows: ids.map((id) => row(id, id, 49)),
    });
    assertEquals(
      d.updates.map(({ id }) => id),
      ["a", "c", "d"],
    );
    assertEquals([report.updated, report.unchanged, report.doubts], [3, 0, []]);
    assertEquals(
      report.price_changes.map(({ handle }) => handle),
      ["a", "c", "d"],
    );
    assertEquals(
      report.review_items.map(({ test_id, message }) => [test_id, message]),
      [
        [
          "b",
          "The provider's price went from £49 to £4900. That is too far to be right, so it was not written. Check the page.",
        ],
      ],
    );
  },
);
