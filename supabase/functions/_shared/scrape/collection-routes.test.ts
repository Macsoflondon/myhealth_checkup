import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  bloodSampleType,
  collectionColumns,
  collectionMethod,
  listingTotal,
  sampleTypeChange,
} from "./collection-routes.ts";

const columns = (routes: Parameters<typeof collectionColumns>[0]) => {
  const c = collectionColumns(routes);
  return (
    c && [
      c.home_kit_available,
      c.clinic_visit_available,
      c.home_phlebotomy_option,
      c.clinic_phlebotomy_cost,
      c.home_phlebotomy_cost,
      c.collection_fee_type,
      c.collection_fee_amount,
    ]
  );
};

Deno.test(
  "each route sets its own flag and cost, and a missing one is null",
  () => {
    // Lola panel, Medichecks kit, Medichecks clinic only, Goodbody in clinic,
    // Goodbody own draw, London Medical Laboratory with and without a kit.
    assertEquals(columns({ own: 0, clinic: 35, nurse: 45 }), [
      false,
      true,
      true,
      35,
      45,
      "self_arranged",
      35,
    ]);
    assertEquals(columns({ kit: 0, own: 0, clinic: 35, nurse: 59 }), [
      true,
      true,
      true,
      35,
      59,
      "none",
      0,
    ]);
    assertEquals(columns({ clinic: 35 }), [
      false,
      true,
      false,
      35,
      null,
      "fixed",
      35,
    ]);
    assertEquals(columns({ clinic: 0, nurse: 20 }), [
      false,
      true,
      true,
      0,
      20,
      "none",
      0,
    ]);
    assertEquals(columns({ own: 0, clinic: 50, nurse: 80 }), [
      false,
      true,
      true,
      50,
      80,
      "self_arranged",
      50,
    ]);
    assertEquals(columns({ kit: 3.99, clinic: 35, nurse: 80 }), [
      true,
      true,
      true,
      35,
      80,
      "fixed",
      3.99,
    ]);
    assertEquals(columns({ kit: 0 }), [
      true,
      false,
      false,
      null,
      null,
      "none",
      0,
    ]);
    assertEquals(columns({ own: 0 }), [
      false,
      false,
      false,
      null,
      null,
      "self_arranged",
      null,
    ]);
    assertEquals(columns({}), null);
  },
);

Deno.test("the total adds only a fee nobody can avoid", () => {
  const total = (
    routes: Parameters<typeof collectionColumns>[0],
    price = 100,
  ) => listingTotal(price, collectionColumns(routes));
  assertEquals(total({ own: 0, clinic: 35 }), 100);
  assertEquals(total({ clinic: 35 }), 135);
  assertEquals(total({ kit: 3.99, clinic: 35 }, 39), 42.99);
  assertEquals(listingTotal(100, null), 100);
  assertEquals(listingTotal(100, null, { type: "mandatory", fee: 20 }), 120);
});

Deno.test(
  "the sample type is changed only when it names other blood samples",
  () => {
    assertEquals(
      bloodSampleType({ kit: 0, clinic: 35 }),
      "Finger-prick or venous",
    );
    assertEquals(bloodSampleType({ own: 0 }), "Venous");
    assertEquals(bloodSampleType({}), null);
    for (const [stored, provided, expected] of [
      ["Venous blood", "Venous", null],
      ["Venous blood (mother) and cheek swab (father)", "Venous", null],
      ["Venous blood", "Finger-prick or venous", "Finger-prick or venous"],
      ["Finger-prick", "Venous", "Venous"],
      ["Finger-prick or venous", "Venous", "Venous"],
      [null, "Stool", "Stool"],
      ["Stool", null, null],
    ] as const)
      assertEquals(
        sampleTypeChange(stored, provided),
        expected,
        `${stored} ${provided}`,
      );
  },
);

Deno.test("the collection line names every route in plain words", () => {
  assertEquals(
    collectionMethod({ kit: 0 }, "Finger-prick"),
    "Home finger-prick kit",
  );
  assertEquals(
    collectionMethod({ kit: 0 }, "Stool"),
    "Self-collected home stool kit",
  );
  assertEquals(
    collectionMethod({ own: 0, clinic: 40, nurse: 60 }, "Venous"),
    "Your own blood draw; clinic phlebotomy; nurse home visit",
  );
  assertEquals(collectionMethod({ clinic: 35 }, "Venous"), "Clinic phlebotomy");
  assertEquals(collectionMethod({}, null), null);
});
