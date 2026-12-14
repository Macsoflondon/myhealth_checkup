import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  lolaHandle,
  lolaProductUrlsFromSitemap,
  parseLolaProductPage,
  runLolaFallback,
} from "./lola-fallback.ts";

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
      price: 815.97,
      source: "page-price",
    });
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

const deps = (writes: boolean, pages: Record<string, string>) => {
  const fetched: Array<{ url: string; at: number }> = [];
  const updates: Array<{ id: string; patch: unknown }> = [];
  let clock = 0;
  return {
    fetched,
    updates,
    value: {
      fetchText: (url: string) => {
        fetched.push({ url, at: clock });
        const text = pages[url];
        return Promise.resolve(
          text === undefined
            ? { status: 404, text: "" }
            : { status: 200, text },
        );
      },
      sleep: (ms: number) => {
        clock += ms;
        return Promise.resolve();
      },
      now: () => clock,
      deadline: 60_000,
      rows: [
        {
          id: "a",
          url: "https://lolahealth.com/products/alpha",
          price: 100,
          in_stock: true,
        },
        {
          id: "b",
          url: "https://lolahealth.com/products/beta",
          price: 50,
          in_stock: true,
        },
        {
          id: "gone",
          url: "https://lolahealth.com/products/retired",
          price: 9,
          in_stock: true,
        },
      ],
      writes,
      update: (id: string, patch: unknown) => {
        updates.push({ id, patch });
        return Promise.resolve(true);
      },
    },
  };
};
const SITEMAP = `<urlset>
  <url><loc>https://lolahealth.com/products/new-one</loc></url>
  <url><loc>https://lolahealth.com/products/alpha</loc></url>
  <url><loc>https://lolahealth.com/products/beta</loc></url>
  <url><loc>https://lolahealth.com/products/broken</loc></url>
</urlset>`;
const PAGES = {
  "https://lolahealth.com/sitemap.xml": SITEMAP,
  "https://lolahealth.com/products/alpha": ld({
    "@type": "Product",
    name: "Alpha",
    offers: offer("110.00", "once"),
  }),
  "https://lolahealth.com/products/beta": ld({
    "@type": "Product",
    name: "Beta",
    offers: offer("50.00", "once", "OutOfStock"),
  }),
  "https://lolahealth.com/products/new-one": ld({
    "@type": "Product",
    name: "New",
    offers: offer("20.00", "once"),
  }),
};

Deno.test("with writes off the run reports and changes nothing", async () => {
  const d = deps(false, PAGES);
  const report = await runLolaFallback(d.value);
  assertEquals(d.updates, []);
  assertEquals(
    {
      found: report.products_found,
      read: report.pages_read,
      failed: report.pages_failed,
      matched: report.matched,
      unmatched: report.unmatched,
      differences: report.price_differences,
      written: report.rows_written,
      missing: report.stored_rows_not_in_sitemap,
      handles: report.unmatched_handles,
    },
    {
      found: 4,
      read: 3,
      failed: 1,
      matched: 2,
      unmatched: 1,
      differences: 1,
      written: 0,
      missing: 1,
      handles: ["new-one"],
    },
  );
  // Stored products first, one request at a time, at least 1.5 seconds apart.
  const pages = d.fetched.slice(1);
  assertEquals(
    pages.map((p) => p.url.split("/").pop()),
    ["alpha", "beta", "new-one", "broken"],
  );
  for (let i = 1; i < pages.length; i++)
    assertEquals((pages[i]?.at ?? 0) - (pages[i - 1]?.at ?? 0) >= 1500, true);
});

Deno.test(
  "with writes on only price and availability change, and never a deactivation",
  async () => {
    const d = deps(true, PAGES);
    const report = await runLolaFallback(d.value);
    assertEquals(d.updates, [
      { id: "a", patch: { price: 110, in_stock: true } },
      { id: "b", patch: { price: 50, in_stock: false } },
    ]);
    assertEquals(report.rows_written, 2);
    assertEquals(JSON.stringify(d.updates).includes("is_active"), false);
  },
);

Deno.test(
  "a short budget stops new requests and reports what was not reached",
  async () => {
    const d = deps(false, PAGES);
    d.value.deadline = 1600;
    const report = await runLolaFallback(d.value);
    assertEquals([report.pages_read, report.not_reached], [2, 2]);
  },
);

Deno.test(
  "a failed or empty sitemap reports an error and reads no pages",
  async () => {
    const none = deps(false, {});
    assertEquals((await runLolaFallback(none.value)).error, "sitemap HTTP 404");
    const empty = deps(false, {
      "https://lolahealth.com/sitemap.xml": "<urlset></urlset>",
    });
    assertEquals(
      (await runLolaFallback(empty.value)).error,
      "sitemap lists no product pages",
    );
    assertEquals(empty.fetched.length, 1);
  },
);
