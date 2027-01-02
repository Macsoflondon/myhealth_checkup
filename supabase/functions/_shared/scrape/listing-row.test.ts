import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  type ListingFacts,
  newListing,
  REFRESHED_COLUMNS,
  refreshedColumns,
  wasPriceColumns,
} from "./listing-row.ts";

const facts = (extra: Partial<ListingFacts> = {}): ListingFacts => ({
  name: "Iron Test",
  handle: "iron-test",
  url: "https://shop.test/products/iron-test",
  price: 49,
  wasPrice: null,
  inStock: true,
  routes: { kit: 0 },
  fee: null,
  sample: "Finger-prick",
  turnaround: null,
  description: null,
  markers: { list: null, count: null, reason: "none" },
  measures: "biomarkers",
  reviewed: null,
  sections: [],
  imageUrl: null,
  ...extra,
});
const STAMP = "2026-12-31T00:00:00.000Z";

Deno.test("a was price is stored only when it is above the price", () => {
  const stored = (price: number, was: number | null | undefined) =>
    wasPriceColumns(price, was).original_price;
  assertEquals(stored(99, 135), 135);
  assertEquals(stored(17, 27.004), 27);
  // Equal, below, absent and unreadable: none.
  assertEquals(stored(89, 89), null);
  assertEquals(stored(89, 89.004), null);
  assertEquals(stored(89, 55), null);
  assertEquals(stored(89, null), null);
  assertEquals(stored(89, undefined), null);
  assertEquals(stored(89, Number.NaN), null);
  assertEquals(stored(89, Number.POSITIVE_INFINITY), null);
  // Both columns hold the same answer.
  assertEquals(wasPriceColumns(99, 135), {
    original_price: 135,
    was_price: 135,
  });
  assertEquals(wasPriceColumns(99, null), {
    original_price: null,
    was_price: null,
  });
});

Deno.test(
  "every read writes the was price, the review and the description, stated or not",
  () => {
    const empty = refreshedColumns(facts(), {}, STAMP);
    for (const column of [
      "original_price",
      "was_price",
      "gp_review_included",
      "description",
      "description_scraped",
      "description_source",
    ])
      assertEquals([column, empty[column]], [column, null]);
    const full = refreshedColumns(
      facts({ wasPrice: 59, reviewed: false, description: "Our words." }),
      {},
      STAMP,
    );
    assertEquals(
      [
        full["original_price"],
        full["gp_review_included"],
        full["description"],
        full["description_source"],
      ],
      [59, false, "Our words.", "scraped_verbatim"],
    );
  },
);

Deno.test("every column a refresh writes is one a sync reads back", () => {
  // A column that is written and not read back counts as changed on every run.
  const stamps = new Set(["last_validated_at", "description_generated_at"]);
  const written = Object.keys(
    refreshedColumns(
      facts({
        wasPrice: 59,
        reviewed: true,
        description: "Our words.",
        turnaround: "Results in 2 working days",
        fee: { collection_fee_type: "none", collection_fee_amount: 0 },
      }),
      { sample_type: null },
      STAMP,
    ),
  ).filter((column) => !stamps.has(column));
  const read = new Set<string>(REFRESHED_COLUMNS);
  assertEquals(
    written.filter((column) => !read.has(column)),
    [],
  );
});

Deno.test("a new test carries what its page states and no default", () => {
  const row = newListing("clinilabs", facts({ wasPrice: 59 }), STAMP);
  assertEquals(
    [row["original_price"], row["was_price"], row["gp_review_included"]],
    [59, 59, null],
  );
  assertEquals("gp_review_included" in row, true);
});
