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
        null,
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

/**
 * The list items of twelve real product pages below their breadcrumb, in the
 * page's order, each once. An old reader took them for biomarkers on 21/07/2026
 * (provider_test_history.biomarkers_list).
 */
const AFTER = [
  "Expert support",
  "Tailored recommendations",
  "Dr Tina Ghela Digital Clinician Lead",
  "Dr Susanna Hayter Digital Clinician",
];
const [CHOICE, REPORT] = [
  "Convenient testing options",
  "Bespoke doctor’s report",
];
const time = (days: number) => `Results in ${days} working days (estimated)`;
const REAL_PAGES: ReadonlyArray<[string, string[], true | null]> = [
  ["Advanced Iron", [time(2), CHOICE, REPORT, ...AFTER], true],
  ["Coeliac", [time(2), CHOICE, REPORT, ...AFTER], true],
  ["Core Health", [time(3), CHOICE, REPORT, ...AFTER], true],
  ["Female Fertility IQ", [time(4), REPORT, CHOICE], true],
  ["Iron and FBC", [time(2), CHOICE, REPORT, ...AFTER], true],
  ["Male Fertility IQ", [time(4), REPORT, CHOICE], true],
  ["Optimal Health", [time(4), CHOICE, REPORT, ...AFTER], true],
  ["qFIT Bowel Cancer Screening", [time(4), CHOICE, REPORT, ...AFTER], true],
  [
    "Skin IQ",
    [time(16), CHOICE, REPORT, "Stay well hydrated before your test."],
    true,
  ],
  [
    "Weight Loss Injection (GLP-1) Monitoring",
    [time(5), CHOICE, REPORT, ...AFTER],
    true,
  ],
  [
    "Root Cause Profile",
    [
      "Results estimated in 8 working days",
      CHOICE,
      "Expert support",
      "Tailored recommendations",
    ],
    null,
  ],
  [
    "Testosterone",
    [
      time(2),
      CHOICE,
      "Track testosterone over time",
      "Actionable next steps",
      "Accredited lab testing",
    ],
    null,
  ],
];

Deno.test("the lists of twelve real pages are read as they stand", () => {
  for (const [name, items, expected] of REAL_PAGES) {
    const page = (tag: string) =>
      medichecksShell(
        `<ol><li><a href="/">Home</a></li><li>/ ${name}</li></ol><h1>${name}</h1><div>${items
          .map((item) => `<${tag}>${item}</${tag}>`)
          .join("")}</div>`,
      );
    assertEquals(medichecksPageReview(page("li")), expected, name);
  }
  // The same bullets, without a line between them.
  assertEquals(
    medichecksPageReview(
      medichecksShell(
        `<h1>Iron</h1><div><span>${time(2)}</span><span>${REPORT}</span><span>${CHOICE}</span></div>`,
      ),
    ),
    true,
  );
});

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

Deno.test("a sentence never says that a review is included", () => {
  const bullets = summary(
    "Results estimated in 2 working days",
    "Convenient testing options",
    "Free delivery",
  );
  for (const words of [
    // The shop's line about the company, on a page that prints it in its content.
    "UK private blood tests and at-home health checks, with results reviewed by doctors.",
    "Results are reviewed by a doctor for a small fee.",
    "Our doctors review your results on request.",
    "Results are reviewed by a doctor only for abnormal values.",
    "Results are no longer reviewed by a doctor.",
    "Results are sent to you directly instead of being reviewed by a doctor.",
    "Unlike our Ultimate test, which includes a doctor's report, this is data only.",
    "Results from our Advanced Thyroid test are reviewed by a doctor.",
    "My results were reviewed by a doctor in a day!",
  ])
    assertEquals(
      medichecksPageReview(medichecksShell(`${bullets}<p>${words}</p>`)),
      null,
      words,
    );
});

Deno.test(
  "only the list above the first link to another product counts",
  () => {
    const list = summary(
      "Results estimated in 8 working days",
      "Bespoke doctor’s report",
      "Free delivery",
    );
    const page = (main: string) =>
      medichecksShell(main).replace(
        "<head>",
        '<head><link rel="canonical" href="https://www.medichecks.com/products/iron">',
      );
    const other = '<a href="/products/thyroid">Advanced Thyroid</a>';
    // A sold-out test shows no list of its own, only the card of another.
    assertEquals(
      medichecksPageReview(
        page(
          `<h1>Iron</h1><p>Sold out</p>${other}${list.replace(/<h1>.*<\/h1>/, "")}`,
        ),
      ),
      null,
    );
    // Its own link, a menu above the title and a card below the list change nothing.
    assertEquals(
      medichecksPageReview(
        page(
          `${other}${list.replace("<ul>", '<a href="/products/iron?variant=1">Kit</a><ul>')}${other}`,
        ),
      ),
      true,
    );
    // Two lists with nothing between them are two lists.
    assertEquals(
      medichecksPageReview(
        page(
          "<h1>Iron</h1><ul><li>Convenient testing options</li><li>Free delivery</li></ul><ul><li>Free delivery</li><li>Bespoke doctor’s report</li></ul>",
        ),
      ),
      null,
    );
  },
);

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
  ])
    assertEquals(
      medichecksPageReview(medichecksShell(`<p>${words}</p>`)),
      null,
      words,
    );
  // The bullet and a denial on one page: neither is taken.
  assertEquals(
    medichecksPageReview(
      medichecksShell(
        `${summary("Bespoke doctor’s report", "Free delivery")}<p>Doctor's comments are not included.</p>`,
      ),
    ),
    null,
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

Deno.test("a page never says that no review is included", () => {
  for (const words of [
    "Our Iron Basic test does not include a doctor's report. This one does.",
    'Choose "results only" and your results will not be reviewed by a doctor.',
    "Results you upload yourself are not reviewed by our doctors.",
    "Many tests come without a doctor's report. Not ours.",
    "Your results are not reviewed by a doctor until all of them are back.",
    "No doctor's report is needed for insurance.",
  ])
    assertEquals(
      medichecksPageReview(medichecksShell(`<h1>Iron</h1><p>${words}</p>`)),
      null,
      words,
    );
});

Deno.test("a list that moved into another element is not stated", () => {
  const time = "Results in 4 working days (estimated)";
  const report = "Bespoke doctor's report";
  for (const list of [
    `<dl><dt>${time}</dt><dd>At the lab</dd><dt>${report}</dt><dd>By email</dd></dl>`,
    `<usp-list items='["${time}","Bespoke doctors report"]'></usp-list>`,
    `<img alt="${time}"><img alt="${report}">`,
    `<script type="application/json">["${time}","${report}"]</script>`,
    `<h3>Doctor's report</h3><p>Included with your results.</p>`,
    `<a href="/products/other">See</a><ul><li>${time}</li><li>${report}</li></ul>`,
  ])
    assertEquals(
      medichecksPageReview(medichecksShell(`<h1>Iron</h1>${list}`)),
      null,
      list,
    );
});

Deno.test("a page in another shape is not read", () => {
  assertEquals(
    medichecksPageReview("<body><p>Doctor's report included</p></body>"),
    undefined,
  );
  assertEquals(medichecksPageReview(""), undefined);
});
