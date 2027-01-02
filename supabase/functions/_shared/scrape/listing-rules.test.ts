import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  automaticallyRetired,
  notATestTitle,
  newPriceInDoubt,
  priceRefused,
  pricesInDoubt,
  providerRename,
  sameNameKey,
  sectionKey,
} from "./listing-rules.ts";

const change = (id: string, type: string, at: string) => ({
  provider_test_id: id,
  change_type: type,
  created_at: at,
});

Deno.test(
  "only a test whose last change is a job's delisting counts as retired by a job",
  () => {
    const retired = automaticallyRetired([
      change("job", "delisted_auto", "2026-10-28T00:00:00Z"),
      // The lead relisted it, then the job retired it again.
      change("twice", "delisted_auto", "2026-10-28T00:00:00Z"),
      change("twice", "relisted_manual", "2026-10-29T00:00:00Z"),
      change("twice", "delisted_auto", "2026-10-31T00:00:00Z"),
      change("person", "delisted_manual", "2026-10-28T00:00:00Z"),
      // A person's decision stands even when a job acted later.
      change("both", "delisted_manual", "2026-10-01T00:00:00Z"),
      change("both", "delisted_auto", "2026-10-28T00:00:00Z"),
      // Brought back, then switched off without an entry: a person did that.
      change("later", "delisted_auto", "2026-10-28T00:00:00Z"),
      change("later", "relisted_auto", "2026-11-28T00:00:00Z"),
      change("other", "price_changed", "2026-11-28T00:00:00Z"),
    ]);
    assertEquals([...retired].sort(), ["job", "twice"]);
  },
);

Deno.test(
  "two names are the same only when every word is, digits and letters too",
  () => {
    assertEquals(
      sameNameKey("TruCheck™ - Early Cancer Screening"),
      sameNameKey("trucheck early cancer  screening"),
    );
    for (const [a, b] of [
      ["PrenatalSAFE 3", "PrenatalSAFE 5"],
      ["Hepatitis B Test", "Hepatitis C Test"],
      ["Vitamin D Blood Test", "Vitamin Blood Test"],
      ["NAD Test", "NAD+ Test"],
    ] as const)
      assertEquals(sameNameKey(a) === sameNameKey(b), false, a);
  },
);

Deno.test("titles that are not tests are named, and tests are not", () => {
  for (const title of [
    "GP Consultation",
    "Blood Draw Appointment",
    "Full Body MRI Scan - Gold",
    "Gift Card",
    "NAD+ Injection Kits by Vivere",
    "ECG Holter - Heart Recording",
    "Purple Tube and 4 x Lancets",
    "Subscription - Cancellation Balance",
    "Iron Test Add-on",
    "Phlebotomy Training Course",
    "Replacement kit",
    "Pharmacogenomics (PGx) Test with Consultation",
  ])
    assertEquals(typeof notATestTitle(title), "string", title);
  for (const title of [
    "NAD Blood Test",
    "Coeliac Screen Blood Test",
    "Galleri® Multi-Cancer Early Detection Blood Test",
    "HPV Cervical Cancer Screening Home Test",
    "Blood Count Test Kit – At-Home Haemoglobin, Red & White Cells, Platelets",
    "Stool Test",
    // Tests named after a treatment. All three are listed today.
    "TRT (Testosterone Replacement Therapy) Blood Test",
    "Weight Loss Injection (GLP-1) Monitoring Blood Test",
    "Accutane (Isotretinoin) Treatment Blood Test",
  ])
    assertEquals(notATestTitle(title), null, title);
});

Deno.test("a section key is the one the database derives", () => {
  assertEquals(sectionKey("Men's Health & Vitamins"), "men-s-health-vitamins");
  assertEquals(sectionKey(" Cancer "), "cancer");
});

Deno.test(
  "a rename is another name, not another way to write the same one",
  () => {
    assertEquals(
      providerRename(
        "Essential Health MOT (16 Biomarkers)",
        " Essential Health Check  Blood Test: 16 Biomarkers ",
      ),
      "Essential Health Check Blood Test: 16 Biomarkers",
    );
    assertEquals(
      providerRename("Everyman", "Everyman Complete"),
      "Everyman Complete",
    );
    // A stored name that is empty takes the provider's.
    assertEquals(
      providerRename(null, "Iron | Ferritin — Test"),
      "Iron | Ferritin — Test",
    );
    for (const [stored, stated] of [
      ["Women's Hormones", "Women’s Hormones"],
      [
        "Gastrointestinal Screen - Viruses",
        "Gastrointestinal Screen – Viruses",
      ],
      ["Omega-3 and -6  Blood Test", "Omega-3 and -6 Blood Test"],
      ["Vitamin D Quickdraw Test", "Vitamin D QuickDraw Test"],
      // The page states no name, or something that is not one.
      ["Iron", null],
      ["Iron", ""],
      ["Iron", " — "],
      ["Iron", "x".repeat(201)],
      // sanitize_popular_provider_tests() would cut these endings off again.
      ["Vital Check", "Vital Check | Lola Health"],
      ["Vital Check", "Vital Check - 56 Biomarkers"],
      ["Vital Check", "Vital Check - A Comprehensive Blood Test"],
    ] as const)
      assertEquals(providerRename(stored, stated), null, String(stated));
  },
);

/** So many tests, each held at one price and read at another. */
const pairs = (count: number, held: number, next: number) =>
  Array.from({ length: count }, () => ({ held, next }));

Deno.test("prices in another unit are seen in both directions", () => {
  // Held in pounds and read in pence, and the other way round.
  for (const [held, next] of [
    [49, 4900],
    [4900, 49],
  ] as const)
    assertEquals(
      typeof pricesInDoubt(pairs(4, held, next)),
      "string",
      `${held} to ${next}`,
    );
  // Three times is still a price of the same test. No price is no move.
  for (const [held, next] of [
    [50, 150],
    [150, 50],
    [0, 49],
    [49, 0],
  ] as const)
    assertEquals(
      pricesInDoubt(pairs(4, held, next)),
      null,
      `${held} to ${next}`,
    );
});

Deno.test(
  "one price in another unit is refused, and four put a run in doubt",
  () => {
    const right = pairs(100, 49, 45);
    assertEquals(
      priceRefused({ held: "49.00", next: 4900 }),
      "The provider's price went from £49 to £4900. That is too far to be right, so it was not written. Check the page.",
    );
    assertEquals(typeof priceRefused({ held: 49, next: 0.49 }), "string");
    assertEquals(priceRefused({ held: 10, next: 500 }), null);
    assertEquals(priceRefused({ held: null, next: 4900 }), null);
    assertEquals(pricesInDoubt([...pairs(3, 49, 4900), ...right]), null);
    assertEquals(
      typeof pricesInDoubt([...pairs(4, 49, 4900), ...right]),
      "string",
    );
  },
);

Deno.test(
  "one amount for most tests is doubted, unless they cost about the same before",
  () => {
    const shop = [39, 59, 99, 149, 419];
    const all = (next: number) => shop.map((held) => ({ held, next }));
    assertEquals(
      pricesInDoubt(all(45)),
      "5 of 5 tests with different prices now all read as £45: we may be reading another amount on the page, so no price was written and no test was added",
    );
    // No single move is over three times: 99 sits within it of every one.
    assertEquals(typeof pricesInDoubt(all(99).slice(0, 4)), "object");
    assertEquals(typeof pricesInDoubt(all(140)), "string");
    // A shop that sells like tests at one price raises them together.
    assertEquals(
      pricesInDoubt(
        [99, 120, 125, 129, 130].map((held) => ({ held, next: 139 })),
      ),
      null,
    );
    assertEquals(pricesInDoubt(pairs(20, 49, 55)), null);
    // Half of them, tests that already cost that, and prices we never held.
    assertEquals(pricesInDoubt([...all(45), ...pairs(5, 60, 60)]), null);
    assertEquals(
      pricesInDoubt([...all(45).slice(0, 4), ...pairs(4, 45, 45)]),
      null,
    );
    assertEquals(pricesInDoubt(pairs(5, 0, 45)), null);
  },
);

Deno.test(
  "prices are doubted when most have moved, and they are more than three or each plainly in another unit",
  () => {
    const moved = (count: number) => pairs(count, 40, 160);
    const still = (count: number) => pairs(count, 40, 45);
    assertEquals(pricesInDoubt(moved(3)), null);
    assertEquals(pricesInDoubt([...moved(4), ...still(4)]), null);
    assertEquals(
      pricesInDoubt([...moved(4), ...still(3)]),
      "4 of 7 prices are over 3 times higher or lower than the ones we hold: their format may have changed, so no price was written and no test was added",
    );
    // Pounds read as pence: three tests, or one, need no more proof.
    assertEquals(typeof pricesInDoubt(pairs(3, 49, 4900)), "string");
    assertEquals(typeof pricesInDoubt(pairs(1, 49, 4900)), "string");
    // One such price among three is one test sold in another form.
    assertEquals(pricesInDoubt([...pairs(1, 49, 4900), ...still(2)]), null);
    // Each of a few must be plainly in another unit, not one of them.
    assertEquals(
      pricesInDoubt([...pairs(1, 49, 4900), ...pairs(1, 40, 160)]),
      null,
    );
    // Fifty times is the limit of "plainly".
    assertEquals(pricesInDoubt(pairs(3, 10, 500)), null);
    assertEquals(typeof pricesInDoubt(pairs(3, 10, 510)), "string");
  },
);

Deno.test("a new product waits when nothing checked its far-off price", () => {
  const held = ["20", 40, 60, 90, null, 0];
  assertEquals(newPriceInDoubt(271, 0, held), true);
  assertEquals(newPriceInDoubt(270, 0, held), false);
  assertEquals(newPriceInDoubt(6, 0, held), true);
  assertEquals(newPriceInDoubt(7, 0, held), false);
  // A listed test read beside it has checked the format.
  assertEquals(newPriceInDoubt(9000, 1, held), false);
  // Three prices are too few to judge by.
  assertEquals(newPriceInDoubt(9000, 0, [20, 40, 60, null]), false);
});
