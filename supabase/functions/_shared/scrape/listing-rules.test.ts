import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  automaticallyRetired,
  notATestTitle,
  newPriceInDoubt,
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

/** One price per pair, each [held, read]. */
const doubted = (...pairs: [unknown, number][]) =>
  pricesInDoubt(pairs.map(([held, next]) => ({ held, next }))) !== null;
const times = (count: number, pair: [unknown, number]) =>
  Array.from({ length: count }, () => pair);

Deno.test("prices in another unit are doubted in both directions", () => {
  // Held in pounds and read in pence, and the other way round. The database
  // can give a price as a text.
  assertEquals(doubted([49, 4900]), true);
  assertEquals(doubted(["4900", 49]), true);
  // Three times is still a price of the same test. No price is no move.
  assertEquals(doubted(...times(9, [50, 150]), ...times(9, [150, 50])), false);
  assertEquals(doubted(...times(9, [0, 4900]), ...times(9, [null, 49])), false);
  assertEquals(doubted(...times(9, [49, 0])), false);
  assertEquals(doubted(), false);
});

Deno.test(
  "prices are doubted when more than three, and most, have moved",
  () => {
    const moved: [number, number] = [50, 151];
    const same: [number, number] = [50, 50];
    assertEquals(doubted(...times(4, moved)), true);
    assertEquals(doubted(...times(3, moved)), false);
    assertEquals(doubted(...times(4, moved), ...times(4, same)), false);
    // Three or fewer are doubted only when each is plainly another unit.
    assertEquals(doubted([50, 2501], [50, 2501]), true);
    assertEquals(doubted([50, 2501], [50, 2500]), false);
    assertEquals(
      pricesInDoubt(
        [...times(4, moved), ...times(3, same)].map(([held, next]) => ({
          held,
          next,
        })),
      ),
      "4 of 7 prices are over 3 times higher or lower than the ones we hold: their format may have changed, so no price was written and no test was added",
    );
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
