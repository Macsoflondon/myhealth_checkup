import { assertEquals, assertRejects } from "jsr:@std/assert@1.0.19";
import type { Listing, MappingWrite, NewMaster } from "./plan.ts";
import {
  runPromotion,
  type PromotionOutcome,
  type PromotionStore,
} from "./run.ts";

const listing = (id: string, over: Partial<Listing> = {}): Listing => ({
  id,
  provider_id: "lola-health",
  provider_test_id: null,
  test_name: `Marker ${id}`,
  description: null,
  price: 12,
  base_price: 12,
  url: `https://lolahealth.com/products/${id}`,
  canonical_category: "liver",
  biomarker_count: 1,
  biomarkers_list: [id],
  sample_type: null,
  turnaround_days_text: null,
  home_kit_available: true,
  clinic_visit_available: false,
  ...over,
});

function fakeStore(listings: Listing[], over: Partial<PromotionStore> = {}) {
  const saved = {
    masters: [] as NewMaster[],
    mappings: [] as MappingWrite[],
    logs: [] as PromotionOutcome[],
  };
  const store: PromotionStore = {
    listings: () => Promise.resolve(listings),
    masters: () => Promise.resolve([]),
    mappings: () => Promise.resolve([]),
    insertMasters: (rows) => {
      saved.masters.push(...rows);
      return Promise.resolve(null);
    },
    upsertMappings: (rows) => {
      saved.mappings.push(...rows);
      return Promise.resolve(null);
    },
    retireMappings: () => Promise.resolve(null),
    setMasterCategory: () => Promise.resolve(null),
    log: (outcome) => {
      saved.logs.push(outcome);
      return Promise.resolve();
    },
    ...over,
  };
  return { store, saved };
}
const many = (n: number) =>
  Array.from({ length: n }, (_, i) => listing(`t${i}`));

Deno.test("a run that maps every listed test succeeds", async () => {
  const { store, saved } = fakeStore(many(450));
  const out = await runPromotion(store);
  assertEquals(out.success, true);
  assertEquals(
    [out.processed, out.mapped, out.master_created],
    [450, 450, 450],
  );
  assertEquals(out.error, undefined);
  assertEquals([saved.masters.length, saved.mappings.length], [450, 450]);
  assertEquals(saved.logs, [out]);
});

Deno.test(
  "a run that leaves a test out does not claim success, and says why",
  async () => {
    const { store } = fakeStore([
      listing("a"),
      listing("b", { canonical_category: null }),
    ]);
    const out = await runPromotion(store);
    assertEquals(out.success, false);
    assertEquals(out.error, "1 of 2 listed tests are not mapped.");
    assertEquals(out.skipped_reasons, { "It has no category page yet.": 1 });
    assertEquals(out.skipped_tests[0].id, "b");
  },
);

Deno.test("one refused row does not hold back its batch", async () => {
  const saved: string[] = [];
  const { store } = fakeStore(many(5), {
    upsertMappings: (rows) => {
      if (rows.some((r) => r.provider_test_uuid === "t3"))
        return Promise.resolve("value too long");
      saved.push(...rows.map((r) => r.provider_test_uuid));
      return Promise.resolve(null);
    },
  });
  const out = await runPromotion(store);
  assertEquals(saved, ["t0", "t1", "t2", "t4"]);
  assertEquals([out.success, out.mapped, out.error_count], [false, 4, 1]);
  assertEquals(out.errors[0], {
    id: "t3",
    msg: "mapping Marker t3: value too long",
  });
  assertEquals(
    out.error,
    "1 of 5 listed tests are not mapped. 1 write failed.",
  );
});

Deno.test(
  "a mapping is not written when its master could not be created",
  async () => {
    const { store, saved } = fakeStore([listing("a"), listing("b")], {
      insertMasters: (rows) =>
        Promise.resolve(
          rows.some((r) => r.test_name === "Marker b") ? "refused" : null,
        ),
    });
    const out = await runPromotion(store);
    assertEquals(
      saved.mappings.map((m) => m.provider_test_uuid),
      ["a"],
    );
    assertEquals([out.success, out.master_created], [false, 1]);
  },
);

Deno.test("a failed read ends the run before anything is written", async () => {
  const { store, saved } = fakeStore(many(3), {
    mappings: () => Promise.reject(new Error("read failed")),
  });
  await assertRejects(() => runPromotion(store), Error, "read failed");
  assertEquals([saved.masters.length, saved.mappings.length], [0, 0]);
});

Deno.test(
  "an empty catalogue is not a success, and a failed log changes nothing",
  async () => {
    assertEquals(
      (await runPromotion(fakeStore([]).store)).error,
      "No listed test was found.",
    );
    const { store } = fakeStore(many(1), {
      log: () => Promise.reject(new Error("log down")),
    });
    assertEquals((await runPromotion(store)).success, true);
  },
);
