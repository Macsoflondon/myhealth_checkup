import { assertEquals } from "jsr:@std/assert@1.0.19";
import type { MasterRow } from "./match.ts";
import {
  planPromotion,
  type Listing,
  type PromotionPlan,
  type StoredMapping,
} from "./plan.ts";

const listing = (over: Partial<Listing> & { id: string }): Listing => ({
  provider_id: "lola-health",
  provider_test_id: null,
  test_name: "Albumin",
  description: null,
  price: 12,
  base_price: 12,
  url: "https://lolahealth.com/products/albumin",
  canonical_category: "liver",
  biomarker_count: 1,
  biomarkers_list: ["Albumin"],
  sample_type: "Venous blood",
  turnaround_days_text: "2 working days",
  home_kit_available: false,
  clinic_visit_available: true,
  ...over,
});
const master = (
  id: string,
  test_name: string,
  category = "liver",
): MasterRow => ({
  id,
  test_name,
  category,
  created_at: "2025-10-03T00:00:00Z",
  biomarker_count: null,
});

/** The database after a plan, so the next run can be planned from it. */
function apply(
  plan: PromotionPlan,
  masters: MasterRow[],
  mappings: StoredMapping[],
) {
  masters.push(
    ...plan.newMasters.map((m) => ({
      ...m,
      created_at: "2026-12-29T00:00:00Z",
      biomarker_count: m.biomarkers.length || null,
    })),
  );
  for (const write of plan.mappings) {
    const held = mappings.find(
      (m) =>
        m.provider_id === write.provider_id &&
        m.test_master_id === write.test_master_id,
    );
    if (held) Object.assign(held, write);
    else mappings.push({ id: `map-${mappings.length}`, ...write });
  }
  for (const mapping of mappings)
    if (plan.retired.includes(mapping.id))
      mapping.availability_status = "discontinued";
  for (const { id, category } of plan.recategorised)
    masters.find((m) => m.id === id)!.category = category;
}
const world = (listings: Listing[], masters: MasterRow[] = []) => {
  const mappings: StoredMapping[] = [];
  let n = 0;
  return {
    listings,
    masters,
    mappings,
    run(provider?: string) {
      const plan = planPromotion({
        listings: this.listings,
        masters,
        mappings,
        provider,
        newId: () => `new-${++n}`,
      });
      apply(plan, masters, mappings);
      return plan;
    },
  };
};

Deno.test(
  "a test whose provider gives no reference is mapped under its row id",
  () => {
    const w = world([listing({ id: "row-1" })]);
    const first = w.run();
    assertEquals(first.skipped, []);
    assertEquals([first.added, first.newMasters.length], [1, 1]);
    assertEquals(w.mappings[0].provider_test_uuid, "row-1");
    assertEquals(w.mappings[0].provider_test_id, "row-1");
    assertEquals(w.mappings[0].turnaround_time_days, 2);

    const second = w.run();
    assertEquals(
      [
        second.added,
        second.changed,
        second.unchanged,
        second.newMasters.length,
      ],
      [0, 0, 1, 0],
    );
  },
);

Deno.test(
  "a mapping follows its listing through a rename, a new reference and a new page",
  () => {
    const w = world([listing({ id: "row-1" })]);
    w.run();
    w.listings = [
      listing({
        id: "row-1",
        test_name: "Serum Protein Check",
        provider_test_id: "serum-protein",
        canonical_category: "general-health",
      }),
    ];
    const plan = w.run();
    assertEquals([plan.changed, plan.newMasters.length], [1, 0]);
    assertEquals(w.mappings.length, 1);
    assertEquals(w.mappings[0].provider_test_id, "serum-protein");
    // The master's page follows the only test it has.
    assertEquals(plan.recategorised, [
      { id: "new-1", category: "general-health" },
    ]);
    assertEquals(w.run().unchanged, 1);
  },
);

Deno.test("two tests of one provider never share a mapping", () => {
  const w = world([
    listing({ id: "a", test_name: "Prenatal Test Plus" }),
    listing({ id: "b", test_name: "Plus Prenatal Test" }),
  ]);
  w.run();
  assertEquals(w.mappings.map((m) => m.provider_test_uuid).sort(), ["a", "b"]);
  assertEquals(w.run().unchanged, 2);
});

Deno.test("the same test from two providers shares a master", () => {
  const w = world(
    [
      listing({ id: "a" }),
      listing({
        id: "b",
        provider_id: "clinilabs",
        provider_test_id: "cl-alb",
        test_name: "Albumin Blood Test",
      }),
    ],
    [master("kept", "Albumin")],
  );
  const plan = w.run();
  assertEquals(plan.newMasters, []);
  assertEquals(
    new Set(w.mappings.map((m) => m.test_master_id)),
    new Set(["kept"]),
  );
});

Deno.test("a test that cannot be mapped is named with the reason", () => {
  const w = world([
    listing({ id: "a", canonical_category: null }),
    listing({ id: "b", test_name: "Blood Test |" }),
    listing({ id: "c", url: null }),
  ]);
  const plan = w.run();
  assertEquals(plan.processed, 3);
  assertEquals(
    plan.skipped.map((s) => [s.id, s.reason]),
    [
      ["a", "It has no category page yet."],
      ["b", "Its name has no words to match on."],
    ],
  );
  assertEquals(
    plan.mappings.map((m) => m.provider_test_uuid),
    ["c"],
  );
});

Deno.test(
  "a mapping is marked discontinued when its test is no longer listed, and comes back with it",
  () => {
    const gone = listing({ id: "gone", test_name: "Globulin" });
    const w = world([listing({ id: "row-1" }), gone]);
    w.run();
    w.listings = [w.listings[0]];
    const plan = w.run();
    assertEquals(plan.retired.length, 1);
    assertEquals(
      w.mappings.find((m) => m.provider_test_uuid === "gone")
        ?.availability_status,
      "discontinued",
    );
    assertEquals(w.run().retired, []);
    w.listings = [w.listings[0], gone];
    const back = w.run();
    assertEquals([back.added, back.newMasters.length], [0, 0]);
    assertEquals(
      w.mappings.find((m) => m.provider_test_uuid === "gone")
        ?.availability_status,
      "available",
    );
  },
);

Deno.test(
  "an older mapping with only a reference stays live while its test is listed",
  () => {
    const w = world(
      [listing({ id: "row-1", provider_test_id: "albumin" })],
      [master("kept", "Albumin"), master("extra", "Albumin Panel")],
    );
    w.mappings.push({
      id: "old",
      provider_id: "lola-health",
      test_master_id: "extra",
      provider_test_uuid: null,
      provider_test_id: "albumin",
      provider_test_name: "Albumin",
      current_price: 12,
      provider_url: null,
      sample_collection_method: null,
      turnaround_time_days: null,
      availability_status: "available",
    });
    const plan = w.run();
    assertEquals(plan.retired, []);
    assertEquals(plan.mappings[0].test_master_id, "extra");
  },
);

Deno.test("a master shared by tests on two pages keeps its category", () => {
  const w = world(
    [
      listing({ id: "a", canonical_category: "heart" }),
      listing({ id: "b", provider_id: "clinilabs", canonical_category: "gut" }),
    ],
    [master("kept", "Albumin")],
  );
  assertEquals(w.run().recategorised, []);
});

Deno.test(
  "a master filed under an old category is still found by its words",
  () => {
    const w = world([listing({ id: "a" })], [master("kept", "Albumin", "gut")]);
    w.run();
    w.masters[0].category = "gut";
    w.listings = [
      listing({ id: "a" }),
      listing({
        id: "b",
        provider_id: "clinilabs",
        test_name: "The Albumin Test",
      }),
    ];
    const plan = w.run();
    assertEquals(plan.newMasters, []);
    assertEquals(plan.recategorised, [{ id: "kept", category: "liver" }]);
  },
);

Deno.test("a run for one provider leaves the others alone", () => {
  const w = world([
    listing({ id: "a" }),
    listing({ id: "b", provider_id: "clinilabs" }),
  ]);
  const plan = w.run("clinilabs");
  assertEquals(plan.processed, 1);
  assertEquals(
    w.mappings.map((m) => m.provider_id),
    ["clinilabs"],
  );
  assertEquals(plan.recategorised, []);
});

Deno.test("a price the database returns as text is not a change", () => {
  const w = world([listing({ id: "a" })]);
  w.run();
  (w.mappings[0] as unknown as Record<string, unknown>).current_price = "12.00";
  assertEquals(w.run().unchanged, 1);
});
