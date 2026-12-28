import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  type CatalogueRow,
  lolaBadgedProducts,
  planPopular,
  POPULAR_SOURCES,
  productHandle,
} from "./popular-lists.ts";

const source = (id: string) => {
  const found = POPULAR_SOURCES.find((s) => s.providerId === id);
  if (!found) throw new Error(`no source for ${id}`);
  return found;
};
const row = (
  id: string,
  handle: string,
  over: Partial<CatalogueRow> = {},
): CatalogueRow => ({
  id,
  test_name: `Test ${id}`,
  url: `https://provider.test/products/${handle}`,
  is_popular: false,
  popularity_rank: null,
  ...over,
});

// Markup as served on 28/12/2026, shortened.
const MEDICHECKS = `
<header id="shopify-section-header"><a href="/products/thyroid-function-blood-test">Menu</a></header>
<div id="shopify-section-template--30618608337283__product-grid" class="shopify-section">
  <a href="/products/optimal-health-blood-test?_pos=1">Optimal Health</a>
  <a href="/products/optimal-health-blood-test">View</a>
  <a href="/products/ultimate-performance-blood-test">Ultimate Performance</a>
</div>
<div id="shopify-section-template--30618608337283__faqs"><a href="/products/another-test">Another</a></div>`;
const GOODBODY = `
<section id="shopify-section-template--1__intro"><a href="/products/not-a-best-seller">Intro</a></section>
<section id="shopify-section-template--1__content"><h2 class="content_head">Our Best Selling Tests</h2>
  <a href="https://goodbodyclinic.com/products/premium-complete-blood-test">1</a>
  <h3>Full Body MRI Scan</h3><a href="/products/full-body-mri-scan-gold">2</a>
  <a href="/products/advanced-well-man-blood-test">3</a>
</section>
<section id="shopify-section-template--1__more"><a href="/products/gift-card">4</a></section>`;
const lolaLink = (handle: string, badge = "") =>
  `<li><a class="group" href="/products/${handle}">${
    badge ? `<span data-ui="badge" data-tone="green">${badge}</span>` : ""
  }<span>${handle}</span><span data-ui="price">£190</span> with Subscribe and save</a></li>`;

Deno.test("Medichecks: only the best-seller grid is read, in order", () => {
  assertEquals(source("medichecks").read(MEDICHECKS), {
    state: "listed",
    handles: ["optimal-health-blood-test", "ultimate-performance-blood-test"],
  });
});

Deno.test(
  "Goodbody: only the section under its own best-seller heading",
  () => {
    assertEquals(source("goodbody-clinic").read(GOODBODY), {
      state: "listed",
      handles: [
        "premium-complete-blood-test",
        "full-body-mri-scan-gold",
        "advanced-well-man-blood-test",
      ],
    });
  },
);

Deno.test("copies that a looping carousel adds do not change the order", () => {
  // Classes as rendered on 28/12/2026: the last slides are copied to the front.
  const swiper = [
    ["signature-well-man", "swiper-slide swiper-slide-duplicate"],
    ["enhanced", "swiper-slide swiper-slide-duplicate swiper-slide-prev"],
    ["premium-complete", "swiper-slide swiper-slide-active"],
    ["signature-well-man", "swiper-slide"],
    ["enhanced", "swiper-slide swiper-slide-duplicate-prev"],
    ["premium-complete", "swiper-slide swiper-slide-duplicate"],
  ];
  const slick = [
    ["enhanced", "slick-slide slick-cloned"],
    ["premium-complete", "slick-slide slick-current slick-active"],
    ["signature-well-man", "slick-slide"],
    ["enhanced", "slick-slide"],
    ["premium-complete", "slick-slide slick-cloned"],
  ];
  for (const slides of [swiper, slick]) {
    const list = slides
      .map(
        ([handle, classes]) =>
          `<div class="${classes}"><a href="/products/${handle}">x</a></div>`,
      )
      .join("");
    assertEquals(
      source("goodbody-clinic").read(
        `<section id="shopify-section-1"><h2>Our Best Selling Tests</h2><div class="slick-slider swiper-wrapper">${list}</div></section>`,
      ),
      {
        state: "listed",
        handles: ["premium-complete", "signature-well-man", "enhanced"],
      },
    );
  }
});

Deno.test("Lola: only products carrying its best-seller badge", () => {
  const page = `<ul>${lolaLink("peak-insights", "Most ordered")}${lolaLink("vital-check")}${lolaLink("core-health", "New")}</ul>`;
  assertEquals(lolaBadgedProducts(page), {
    state: "listed",
    handles: ["peak-insights"],
  });
  assertEquals(lolaBadgedProducts(`<ul>${lolaLink("vital-check")}</ul>`), {
    state: "none",
  });
});

Deno.test("Lola: a badge inside page data does not count", () => {
  const page = `${lolaLink("vital-check")}<script>${lolaLink("core-health", "Most ordered")}</script>`;
  assertEquals(lolaBadgedProducts(page), { state: "none" });
  // An end tag may carry a space or attributes, and a cut-off page has none.
  for (const end of ["</script >", "</SCRIPT\n>", ""])
    assertEquals(
      lolaBadgedProducts(
        `${lolaLink("vital-check")}<script>${lolaLink("core-health", "Most ordered")}${end}`,
      ),
      { state: "none" },
    );
});

Deno.test("a page that is not the expected one concludes nothing", () => {
  for (const { providerId, read } of POPULAR_SOURCES)
    for (const html of ["", "<html><h1>Just a moment...</h1></html>"])
      assertEquals(read(html).state, "unreadable", providerId);
});

Deno.test("no source is a sorted listing, which robots.txt closes", () => {
  for (const { url } of POPULAR_SOURCES)
    assertEquals(/sort_by|products\.json/.test(url), false, url);
});

Deno.test("product handles come from links only", () => {
  assertEquals(
    productHandle("https://x.test/products/Peak-Insights?variant=1"),
    "peak-insights",
  );
  assertEquals(productHandle("https://x.test/product/peak"), null);
  assertEquals(productHandle(null), null);
});

Deno.test("matching is by exact handle, five at most, ranked in order", () => {
  const rows = ["a", "b", "c", "d", "e", "f"].map((h) => row(`id-${h}`, h));
  const plan = planPopular(["mri-scan", "b", "a", "c", "d", "e", "f"], rows);
  assertEquals(
    plan.label.map((l) => [l.id, l.rank]),
    [
      ["id-b", 1],
      ["id-a", 2],
      ["id-c", 3],
      ["id-d", 4],
      ["id-e", 5],
    ],
  );
  assertEquals(plan.unmatched, ["mri-scan"]);
});

Deno.test("a similar name is never enough", () => {
  assertEquals(
    planPopular(
      ["vitamin-b12-injection"],
      [row("id", "vitamin-b12-blood-test", { test_name: "Vitamin B12" })],
    ).label,
    [],
  );
});
