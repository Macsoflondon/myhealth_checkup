import { assertEquals } from "jsr:@std/assert@1.0.19";
import { medichecksPageReview } from "./medichecks-page.ts";

/**
 * The shell is the one of a real page of the shop (its privacy policy, saved on
 * 30/12/2026): the company line in the page's data, "Our doctors" in the menu,
 * the page's own words in <main id="MainContent">, and the notice in the footer.
 * No product page's markup could be saved. The words of the two tests named
 * "as the pages word it" are the pages' own, read on 31/12/2026. The other
 * words are made up.
 */
export const medichecksShell = (main: string): string =>
  `<html><head><script type="application/ld+json">{"@type":"OnlineStore","name":"Medichecks","description":"UK private blood tests and at-home health checks, with results reviewed by doctors."}</script></head><body>
<header class="c-header"><a href="/pages/meet-our-doctors">Our doctors</a><p>Results reviewed by our doctors</p></header>
<main id="MainContent" class="content-for-layout focus-none c-main" role="main" tabindex="-1">${main}</main>
<footer id="shopify-section-footer"><span>Test results are for information purposes only. If you have any health concerns, please discuss these with your GP.</span><p>Doctor's report included</p></footer></body></html>`;

/** The list beside the price, as a product page shows it. */
const summary = (...bullets: string[]): string =>
  `<h1>Advanced Vitamins Blood Test</h1><p>£79</p><ul>${bullets
    .map((bullet) => `<li><svg aria-hidden="true"></svg>${bullet}</li>`)
    .join("")}</ul><p>How do you want to take your sample?</p>`;

Deno.test(
  "as the pages word it: the bullet beside the price is the statement",
  () => {
    // Advanced Vitamins, and the two testosterone panels that come with one.
    for (const bullets of [
      [
        "Results estimated in 8 working days",
        "Bespoke doctor’s report",
        "Free delivery",
      ],
      [
        "Convenient testing options",
        "Bespoke doctor's report",
        "Free delivery",
      ],
      ["Bespoke doctor’s report", "Free delivery"],
      ["✓ Bespoke doctor’s report", "✓ Free delivery"],
      ["• Doctor's report", "• Free delivery"],
    ])
      assertEquals(
        medichecksPageReview(medichecksShell(summary(...bullets))),
        true,
        bullets.join(" | "),
      );
  },
);

Deno.test(
  "as the pages word it: a test with no such bullet is not stated",
  () => {
    // Free and Total Testosterone: these bullets, and these words lower down.
    assertEquals(
      medichecksPageReview(
        medichecksShell(
          summary(
            "Results estimated in 2 working days",
            "Convenient testing options",
            "Free delivery",
          ) +
            "<p>Do not take biotin supplements for two days before this test, discuss this with your doctor if it is prescribed.</p>" +
            "<p>We can advise on next steps, whether that's a second test or a consultation with a TRT specialist.</p>",
        ),
      ),
      null,
    );
    // A bullet that says more than the report itself is a sentence, and these
    // sentences state nothing about this test.
    for (const bullet of [
      "Add a bespoke doctor's report for £10",
      "Optional doctor's report",
      "Doctor's report available on request",
      "Bespoke doctor's report not included",
      "Doctors",
      "Report",
      "Bespoke report",
    ])
      assertEquals(
        medichecksPageReview(medichecksShell(summary("Free delivery", bullet))),
        bullet === "Bespoke doctor's report not included" ? false : null,
        bullet,
      );
    // The same bullet under another product further down is not this test's.
    assertEquals(
      medichecksPageReview(
        medichecksShell(
          summary("Free delivery") +
            "<h2>You may also like</h2><ul><li>Bespoke doctor’s report</li></ul>",
        ),
      ),
      null,
    );
  },
);

Deno.test("a list that is not broken into lines is read the same", () => {
  const joined = (...bullets: string[]) =>
    medichecksShell(
      `<h1>Advanced Vitamins Blood Test</h1><div>${bullets
        .map((bullet) => `<span>${bullet}</span>`)
        .join("")}</div><p>How do you want to take your sample?</p>`,
    );
  const beside = ["Results estimated in 8 working days", "Free delivery"];
  assertEquals(
    medichecksPageReview(
      joined(beside[0]!, "Bespoke doctor’s report", beside[1]!),
    ),
    true,
  );
  assertEquals(medichecksPageReview(joined(...beside)), null);
  assertEquals(
    medichecksPageReview(joined(...beside, "Bespoke doctor’s report", "£10")),
    null,
  );
});

Deno.test("the bullet of another product, or of an extra, says nothing", () => {
  const own = summary(
    "Results estimated in 2 working days",
    "Convenient testing options",
    "Free delivery",
  );
  const card =
    "<div><h3>Advanced Vitamins</h3><p>£79</p><ul><li>Results estimated in 8 working days</li><li>Bespoke doctor’s report</li><li>Free delivery</li></ul></div>";
  for (const [what, main] of [
    [
      "a card under a heading we do not know",
      `${own}<h2>Go further</h2>${card}`,
    ],
    ["a card with no heading", own + card],
    [
      "an extra with its price",
      `${own}<ul><li>Bespoke doctor’s report</li><li>£10</li></ul>`,
    ],
    [
      "an extra, its price first",
      `${own}<p>£10</p><p>Bespoke doctor’s report</p>`,
    ],
    [
      "the bullet with nothing beside it",
      "<h1>Iron</h1><p>Bespoke doctor’s report</p>",
    ],
    [
      "an extra at the end of the list",
      summary("Free delivery", "Bespoke doctor’s report").replace(
        "</ul>",
        "<li>Add for £10</li></ul>",
      ),
    ],
    ["a cross", summary("✗ Bespoke doctor’s report", "✓ Free delivery")],
    ["struck out", summary("<s>Bespoke doctor’s report</s>", "Free delivery")],
  ] as const)
    assertEquals(medichecksPageReview(medichecksShell(main)), null, what);
  // An announcement above the list is not the list.
  assertEquals(
    medichecksPageReview(
      medichecksShell(
        `<p>Free delivery on orders over £50</p><a>Reviews</a>${summary("Bespoke doctor’s report", "Free delivery")}`,
      ),
    ),
    true,
  );
});

Deno.test("advice and paid reviews are no statement", () => {
  for (const words of [
    "Have your results reviewed by a doctor for £29.",
    "Upgrade to have your results reviewed by a doctor.",
    "You can have your results reviewed by one of our doctors.",
    "We recommend that abnormal results are reviewed by your GP.",
    "Results outside the range must be reviewed by your own doctor.",
    "Your doctor will review your results at your next appointment.",
    "Doctor's report included from £20.",
  ])
    assertEquals(
      medichecksPageReview(medichecksShell(`<p>${words}</p>`)),
      null,
      words,
    );
});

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
