import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  planPromotion,
  type Listing,
  type MarkerNames,
  type PromotionPlan,
  type StoredMapping,
  type StoredMaster,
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
): StoredMaster => ({
  id,
  test_name,
  category,
  created_at: "2025-10-03T00:00:00Z",
  biomarker_count: null,
});

/** "Total testosterone" is "Testosterone", as in the library. */
const names: MarkerNames = {
  key: (label) => label.toLowerCase().replace(/^total /, ""),
};

/** The database after a plan, so the next run can be planned from it. */
function apply(
  plan: PromotionPlan,
  masters: StoredMaster[],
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
  const gone = new Set(plan.retired);
  for (const { id, by, details } of plan.replaced) {
    gone.add(id);
    if (details)
      Object.assign(
        mappings.find(
          (m) =>
            m.provider_id === by.provider_id &&
            m.test_master_id === by.test_master_id,
        )!,
        details,
      );
  }
  for (const mapping of mappings)
    if (gone.has(mapping.id)) mapping.availability_status = "discontinued";
  for (const { id, category } of plan.recategorised)
    masters.find((m) => m.id === id)!.category = category;
  for (const { id, biomarkers } of plan.relisted)
    masters.find((m) => m.id === id)!.biomarkers = biomarkers;
}
const world = (listings: Listing[], masters: StoredMaster[] = []) => {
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
        names,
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

const stored = (
  over: Partial<StoredMapping> & { id: string; test_master_id: string },
): StoredMapping => ({
  provider_id: "lola-health",
  provider_test_uuid: null,
  provider_test_id: "albumin",
  provider_test_name: "Albumin",
  current_price: 12,
  provider_url: null,
  sample_collection_method: null,
  turnaround_time_days: null,
  availability_status: "available",
  ...over,
});
const available = (mappings: StoredMapping[]) =>
  mappings
    .filter((m) => m.availability_status === "available")
    .map((m) => m.id);
/** One listed test whose three masters are all mapped to it. The oldest stays. */
const threeMappings = (over: Partial<Listing> = {}) => {
  const w = world(
    [listing({ id: "row-1", provider_test_id: "albumin", ...over })],
    [
      master("a-stays", "Albumin"),
      master("b-reference", "Albumin Check"),
      master("c-same-row", "Albumin Panel"),
    ],
  );
  w.mappings.push(
    stored({ id: "by-reference", test_master_id: "b-reference" }),
    stored({
      id: "same-row",
      test_master_id: "c-same-row",
      provider_test_uuid: "row-1",
    }),
    stored({
      id: "current",
      test_master_id: "a-stays",
      provider_test_uuid: "row-1",
    }),
  );
  return w;
};

Deno.test(
  "a listed test keeps one available mapping: the one this run writes",
  () => {
    const w = threeMappings();
    const plan = w.run();
    assertEquals(plan.mappings[0].test_master_id, "a-stays");
    assertEquals(plan.retired, []);
    assertEquals(
      plan.replaced.map((r) => [r.id, r.by.test_master_id, r.details]),
      [
        ["by-reference", "a-stays", null],
        ["same-row", "a-stays", null],
      ],
    );
    assertEquals(available(w.mappings), ["current"]);

    const second = w.run();
    assertEquals(
      [second.replaced, second.retired, second.changed, second.added],
      [[], [], 0, 0],
    );
    assertEquals(available(w.mappings), ["current"]);
  },
);

Deno.test(
  "details the listing reads from a replaced mapping move to the one that stays",
  () => {
    const w = threeMappings();
    // The listing ranks mappings with the test's row id first, then those with
    // details. Only "same-row" is read.
    Object.assign(w.mappings[0], { clinical_review_type: "optional" });
    Object.assign(w.mappings[1], {
      collection_method: "home_visit",
      clinical_review_type: "included",
      clinical_review_fee: 0,
    });
    const plan = w.run();
    assertEquals(
      plan.replaced.map((r) => [r.id, r.details]),
      [
        ["by-reference", null],
        [
          "same-row",
          {
            sample_type: null,
            collection_method: "home_visit",
            collection_fee_type: null,
            collection_fee_amount: null,
            clinical_review_type: "included",
            clinical_review_fee: 0,
            clinical_review_professional: null,
            policy_source_url: null,
            collection_fee_verification: null,
            clinical_review_verification: null,
          },
        ],
      ],
    );
    const stays = w.mappings.find((m) => m.id === "current")!;
    assertEquals(
      [stays.clinical_review_type, stays.clinical_review_fee],
      ["included", 0],
    );
    assertEquals(w.run().replaced, []);
  },
);

Deno.test("a mapping that stays keeps details of its own", () => {
  const w = threeMappings();
  Object.assign(w.mappings[1], { clinical_review_type: "included" });
  Object.assign(w.mappings[2], { clinical_review_type: "optional" });
  assertEquals(
    w.run().replaced.map((r) => r.details),
    [null, null],
  );
  assertEquals(
    w.mappings.find((m) => m.id === "current")!.clinical_review_type,
    "optional",
  );
});

Deno.test("a test the run leaves out keeps the mappings it has", () => {
  const w = threeMappings({ canonical_category: null });
  const plan = w.run();
  assertEquals([plan.skipped.length, plan.mappings], [1, []]);
  assertEquals([plan.replaced, plan.retired], [[], []]);
  assertEquals(available(w.mappings), ["by-reference", "same-row", "current"]);
});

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

Deno.test(
  "a master an admin chose is kept, whatever the older mapping says",
  () => {
    const iron = listing({
      id: "a",
      test_name: "Iron Status",
      biomarker_count: 3,
    });
    const shared = listing({
      id: "b",
      provider_id: "medichecks",
      test_name: "Iron Profile",
      biomarker_count: 3,
    });
    // Keeps the provider in the run while its iron test is off sale.
    const zinc = listing({ id: "z", test_name: "Zinc" });
    const masters = [
      { ...master("old", "Iron Status"), created_at: "2025-01-01T00:00:00Z" },
      master("new", "Iron Profile"),
    ];
    const mappings: StoredMapping[] = [];
    const run = (listings: Listing[]) => {
      const plan = planPromotion({
        listings,
        masters,
        mappings,
        names,
        newId: () => "made",
      });
      apply(plan, masters, mappings);
      return plan;
    };
    const linkOf = (id: string) =>
      mappings
        .filter(
          (m) =>
            m.provider_test_uuid === id &&
            m.availability_status === "available",
        )
        .map((m) => m.test_master_id);
    run([iron, shared, zinc]);
    assertEquals(linkOf("a"), ["old"]);

    // What admin_set_test_master() leaves behind.
    const before = mappings.find((m) => m.test_master_id === "old")!;
    before.availability_status = "discontinued";
    mappings.push({
      ...before,
      id: "chosen",
      test_master_id: "new",
      availability_status: "available",
      confirmed_test_id: "a",
    });
    for (let i = 0; i < 2; i++) {
      const plan = run([iron, shared, zinc]);
      assertEquals(
        [plan.added, plan.changed, plan.newMasters.length],
        [0, 0, 0],
      );
      assertEquals(linkOf("a"), ["new"]);
    }

    // Taken off sale and listed again: the choice still holds.
    run([shared, zinc]);
    assertEquals(linkOf("a"), []);
    run([iron, shared, zinc]);
    assertEquals(linkOf("a"), ["new"]);

    // While it was off sale the provider listed another test under that master:
    // two tests of one provider never share one.
    run([shared, zinc]);
    const other = listing({
      id: "c",
      test_name: "Iron Profile",
      biomarker_count: 3,
    });
    run([other, shared, zinc]);
    assertEquals(linkOf("c"), ["new"]);
    run([iron, other, shared, zinc]);
    assertEquals([linkOf("a"), linkOf("c")], [["old"], ["new"]]);
  },
);

Deno.test(
  "a provider with no listed test left keeps no available mapping",
  () => {
    const w = world([
      listing({ id: "row-1" }),
      listing({ id: "row-2", test_name: "Bilirubin" }),
      listing({ id: "row-3", provider_id: "medichecks", test_name: "Urea" }),
    ]);
    w.run();
    const states = (provider: string) =>
      w.mappings
        .filter((m) => m.provider_id === provider)
        .map((m) => m.availability_status);
    w.listings = w.listings.filter((t) => t.provider_id === "medichecks");

    assertEquals(w.run("medichecks").retired, []);
    assertEquals(w.run().retired.length, 2);
    assertEquals(states("lola-health"), ["discontinued", "discontinued"]);
    assertEquals(states("medichecks"), ["available"]);

    const again = w.run();
    assertEquals([again.retired, again.changed, again.added], [[], 0, 0]);
  },
);

Deno.test("a catalogue read with no listed test retires nothing", () => {
  const w = world([listing({ id: "row-1" })]);
  w.run();
  w.listings = [];
  assertEquals(w.run().retired, []);
});

Deno.test("a master's list is what its listed tests share now", () => {
  const w = world([
    listing({ id: "row-1", biomarkers_list: null }),
    listing({
      id: "row-2",
      provider_id: "medichecks",
      test_name: "Hormones",
      biomarkers_list: ["Testosterone", "SHBG", "FSH"],
    }),
    listing({
      id: "row-3",
      provider_id: "clinilabs",
      test_name: "Hormones",
      biomarkers_list: ["FSH", "Total testosterone", "LH"],
    }),
  ]);
  w.run();
  const list = (name: string) =>
    w.masters.find((m) => m.test_name === name)!.biomarkers;
  assertEquals(list("Albumin"), []);
  assertEquals(list("Hormones"), ["Testosterone", "FSH"]);
  assertEquals(w.run().relisted, []);

  // The providers now publish other lists. One names none.
  w.listings[0].biomarkers_list = ["Albumin"];
  w.listings[2].biomarkers_list = null;
  assertEquals(w.run().relisted, [
    { id: "new-1", biomarkers: ["Albumin"] },
    { id: "new-2", biomarkers: [] },
  ]);
  assertEquals(w.run().relisted, []);
  // A test the run leaves out still counts, and a master with no test keeps its list.
  w.listings[2].canonical_category = null;
  w.listings = w.listings.slice(1);
  assertEquals(w.run().relisted, []);
  assertEquals(list("Albumin"), ["Albumin"]);
});

Deno.test(
  "a run for one provider, or without the library, refreshes no list",
  () => {
    const w = world([listing({ id: "row-1", biomarkers_list: null })]);
    w.run();
    w.listings[0].biomarkers_list = ["Albumin"];
    assertEquals(w.run("lola-health").relisted, []);
    const plan = planPromotion({
      listings: w.listings,
      masters: w.masters,
      mappings: w.mappings,
      names: null,
      newId: () => "none",
    });
    assertEquals(plan.relisted, []);
  },
);

Deno.test("a panel whose tests share one marker is still a panel", () => {
  const w = world([
    listing({
      id: "row-1",
      test_name: "Thyroid",
      biomarker_count: 3,
      biomarkers_list: ["TSH", "FT4", "FT3"],
    }),
    listing({
      id: "row-2",
      provider_id: "medichecks",
      test_name: "Thyroid",
      biomarker_count: 2,
      biomarkers_list: ["TSH", "TPO"],
    }),
  ]);
  w.run();
  assertEquals(w.masters[0].biomarkers, ["TSH"]);
  w.masters[0].biomarker_count = 1;
  w.listings.push(
    listing({
      id: "row-3",
      provider_id: "clinilabs",
      test_name: "Thyroid",
      biomarkers_list: ["TSH"],
    }),
  );
  assertEquals(w.run().newMasters.length, 1);
});

Deno.test("hours, weeks and ranges become whole days on a mapping", () => {
  const w = world(
    (
      [
        ["24-48 hours", 2],
        ["Results in 4 hours", 1],
        ["Results in 2–3 weeks", 21],
        ["Results in 10–20 working days", 20],
        ["Next day results", 1],
        [null, null],
      ] as const
    ).map(([text], i) =>
      listing({
        id: `t${i}`,
        test_name: `Test ${i}`,
        turnaround_days_text: text,
      }),
    ),
  );
  const plan = w.run();
  assertEquals(
    plan.mappings.map((m) => m.turnaround_time_days),
    [2, 1, 21, 20, 1, null],
  );
  // A master made from a test without a description gets no words of ours.
  assertEquals(
    plan.newMasters.map((m) => [m.typical_turnaround_days, m.description])[0],
    [2, ""],
  );
});
