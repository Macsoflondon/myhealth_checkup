import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  lolaHandle,
  lolaProductUrlsFromSitemap,
  parseLolaProductPage,
  lolaGoneReason,
  runLolaPageSync,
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
  const updates: Array<{ id: string; patch: unknown; changed: boolean }> = [];
  const deactivated: Array<{ id: string; reason: string }> = [];
  let clock = 0;
  return {
    fetched,
    updates,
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
        row("p", "panel", 190, { total_expected_cost: 235, clinic_phlebotomy_cost: 35 }),
        row("gone", "retired", 9),
        row("shaky", "shaky", 9),
      ],
      writes,
      previousPendingIds,
      update: (r: { id: string }, patch: unknown, changed: boolean) => {
        updates.push({ id: r.id, patch, changed });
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
  assertEquals([d.updates, d.deactivated], [[], []]);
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
      failed: [{ handle: "shaky", reason: "HTTP 503" }],
      extra: ["new-one"],
      pending: ["gone"],
    },
  );
  // Rows the sitemap dropped first, one request at a time, 1.5 seconds apart.
  const pages = d.fetched.slice(1);
  assertEquals(
    pages.map((p) => p.url.split("/").pop()),
    ["retired", "shaky", "alpha", "beta", "panel"],
  );
  for (let i = 1; i < pages.length; i++)
    assertEquals((pages[i]?.at ?? 0) - (pages[i - 1]?.at ?? 0) >= 1500, true);
});

Deno.test(
  "writes refresh price, base price, total, stock and timestamps, never fee fields",
  async () => {
    const d = deps(true, PAGES);
    const report = await runLolaPageSync(d.value);
    const byId = Object.fromEntries(
      d.updates.map((u) => [u.id, u as { patch: Record<string, unknown>; changed: boolean }]),
    );
    // Lowest one-off variant; the total is the clinic route, as on the feed path.
    assertEquals(
      [byId["p"]?.patch["price"], byId["p"]?.patch["base_price"], byId["p"]?.patch["total_expected_cost"], byId["p"]?.changed],
      [200, 200, 235, true],
    );
    assertEquals([byId["a"]?.patch["price"], byId["a"]?.changed], [110, true]);
    // An unchanged row still gets fresh timestamps.
    assertEquals([byId["b"]?.patch["price"], byId["b"]?.changed], [50, false]);
    for (const update of d.updates)
      assertEquals(Object.keys(update.patch as object).sort(), [
        "base_price",
        "in_stock",
        "last_validated_at",
        "price",
        "scraped_at",
        "total_expected_cost",
        "updated_at",
      ]);
    assertEquals([report.matched, report.updated, report.unchanged], [3, 2, 1]);
    assertEquals(report.price_changes.map((c) => [c.handle, c.price_from, c.price_to, c.total_to]), [
      ["alpha", 100, 110, 110],
      ["panel", 190, 200, 235],
    ]);
  },
);

Deno.test(
  "a row gone from the sitemap and the site is pending first, deactivated on the next run",
  async () => {
    const first = deps(true, PAGES);
    const one = await runLolaPageSync(first.value);
    assertEquals(first.deactivated, []);
    assertEquals(one.delisting.pending.map((e) => [e.id, e.reason]), [
      ["gone", "not in sitemap, lands on a listing page"],
    ]);
    const second = deps(true, PAGES, one.delisting.pending_ids);
    const two = await runLolaPageSync(second.value);
    assertEquals(second.deactivated, [
      { id: "gone", reason: "not in sitemap, lands on a listing page" },
    ]);
    assertEquals(two.delisting.deactivated.map((e) => e.id), ["gone"]);
    assertEquals(two.delisting.pending_ids, []);
  },
);

Deno.test(
  "403, 429, 5xx and timeouts never deactivate, even when pending and off the sitemap",
  async () => {
    for (const status of [403, 429, 500, 503, 0]) {
      const d = deps(
        true,
        { ...PAGES, "https://lolahealth.com/products/retired": { status, text: "" } },
        ["gone", "shaky"],
      );
      const report = await runLolaPageSync(d.value);
      assertEquals(d.deactivated, [], `status ${status}`);
      assertEquals(report.delisting.pending_ids, [], `status ${status}`);
    }
    assertEquals(lolaGoneReason({ status: 404, finalUrl: "x" }), "HTTP 404");
    assertEquals(lolaGoneReason({ status: 410, finalUrl: "x" }), "HTTP 410");
    assertEquals(
      lolaGoneReason({ status: 200, finalUrl: "https://lolahealth.com/products/x" }),
      null,
    );
  },
);

Deno.test("a 404 for a product the sitemap still lists is a failed page", async () => {
  const pages = { ...PAGES };
  delete pages["https://lolahealth.com/products/alpha"];
  const d = deps(true, pages, ["a"]);
  const report = await runLolaPageSync(d.value);
  assertEquals(d.deactivated, []);
  assertEquals(
    report.failed_pages.find((page) => page.handle === "alpha"),
    {
    handle: "alpha",
      reason: "HTTP 404 but still in the sitemap",
    },
  );
});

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
    assertEquals((await runLolaPageSync(none.value)).error, "sitemap HTTP 404");
    assertEquals(none.fetched.length, 1);
    const empty = deps(false, {
      "https://lolahealth.com/sitemap.xml": "<urlset></urlset>",
    });
    assertEquals(
      (await runLolaPageSync(empty.value)).error,
      "sitemap lists no product pages",
    );
    assertEquals(empty.fetched.length, 1);
  },
);
