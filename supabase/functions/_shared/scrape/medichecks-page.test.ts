import { assertEquals } from "jsr:@std/assert@1.0.19";
import { medichecksPageReview } from "./medichecks-page.ts";

/**
 * The shell is the one of a real page of the shop (its privacy policy, saved on
 * 30/12/2026): the company line in the page's data, "Our doctors" in the menu,
 * the page's own words in <main id="MainContent">, and the notice in the footer.
 * The words of the product are made up, because no product page could be saved.
 */
export const medichecksShell = (main: string): string =>
  `<html><head><script type="application/ld+json">{"@type":"OnlineStore","name":"Medichecks","description":"UK private blood tests and at-home health checks, with results reviewed by doctors."}</script></head><body>
<header class="c-header"><a href="/pages/meet-our-doctors">Our doctors</a><p>Results reviewed by our doctors</p></header>
<main id="MainContent" class="content-for-layout focus-none c-main" role="main" tabindex="-1">${main}</main>
<footer id="shopify-section-footer"><span>Test results are for information purposes only. If you have any health concerns, please discuss these with your GP.</span><p>Doctor's report included</p></footer></body></html>`;

Deno.test("a review counts only where the page says it plainly", () => {
  for (const words of [
    "Doctor's comments are included.",
    "Doctor’s report included",
    "Your results include a doctor's report.",
    "Every result is reviewed by one of our qualified doctors.",
    "Your results will be reviewed by a UK-registered GP.",
    "Our doctors review your results and add their comments.",
    "Doctor-reviewed results in your online account",
  ])
    assertEquals(
      medichecksPageReview(medichecksShell(`<p>${words}</p>`)),
      true,
      words,
    );
  for (const words of [
    "Doctor's comments are not included with this test.",
    "This test does not include a doctor's report.",
    "Results are sent without a doctor's review.",
    "These results are not reviewed by a doctor.",
  ])
    assertEquals(
      medichecksPageReview(medichecksShell(`<p>${words}</p>`)),
      false,
      words,
    );
});

Deno.test("a page that says neither is not stated", () => {
  for (const words of [
    "Measures 13 vitamins.",
    // Its own words on other tests, from the stored catalogue.
    "Do not take biotin supplements for two days before this test, discuss this with your doctor if it is prescribed.",
    "If your results are positive, please note that our doctors cannot offer specific advice regarding the next steps.",
    "Will my results be reviewed by a doctor?",
    "Add an optional doctor's report for £20.",
    "GP Monitoring Tests",
    "Share your doctor's report with us.",
    "Doctor's comments are included. Doctor's comments are not included.",
  ])
    assertEquals(
      medichecksPageReview(medichecksShell(`<p>${words}</p>`)),
      null,
      words,
    );
  // A customer's words and another product's are not this product's.
  assertEquals(
    medichecksPageReview(
      medichecksShell(
        "<h1>Ferritin</h1><h2>Reviews</h2><p>My results were reviewed by a doctor.</p>",
      ),
    ),
    null,
  );
});

Deno.test("a page in another shape is not read", () => {
  assertEquals(
    medichecksPageReview("<body><p>Doctor's report included</p></body>"),
    undefined,
  );
  assertEquals(medichecksPageReview(""), undefined);
});
