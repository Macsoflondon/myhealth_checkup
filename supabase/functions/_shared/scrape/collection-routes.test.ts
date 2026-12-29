import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  bloodSampleType,
  collectionColumns,
  collectionFee,
  collectionMethod,
  listingTotal,
  ownDrawFee,
  sampleTypeChange,
} from "./collection-routes.ts";

type Routes = Parameters<typeof collectionColumns>[0];
const columns = (routes: Routes) => {
  const c = collectionColumns(routes);
  return (
    c && [
      c.home_kit_available,
      c.clinic_visit_available,
      c.home_phlebotomy_option,
      c.clinic_phlebotomy_cost,
      c.home_phlebotomy_cost,
    ]
  );
};
const LOLA_PANEL = { own: 0, clinic: 35, nurse: 45 };
const LOLA_KIT = { kit: 0, clinic: 35, nurse: 45 };
const GOODBODY_OWN = { own: 0, clinic: 50, nurse: 80 };
const GOODBODY_CLINIC = { clinic: 0, nurse: 20 };
const LML_KIT = { kit: 3.99, clinic: 35, nurse: 80 };

Deno.test(
  "each route sets its own flag and cost, and one that is not sold is null",
  () => {
    assertEquals(columns(LOLA_PANEL), [false, true, true, 35, 45]);
    assertEquals(columns(LOLA_KIT), [true, true, true, 35, 45]);
    assertEquals(columns(GOODBODY_CLINIC), [false, true, true, 0, 20]);
    assertEquals(columns(LML_KIT), [true, true, true, 35, 80]);
    assertEquals(columns({ clinic: 35 }), [false, true, false, 35, null]);
    assertEquals(columns({ kit: 0 }), [true, false, false, null, null]);
    assertEquals(columns({}), null);
  },
);

Deno.test(
  "a fee type is stored only when the price leaves the draw to you, except at Lola",
  () => {
    const fee = (value: ReturnType<typeof ownDrawFee>) => [
      value.collection_fee_type,
      value.collection_fee_amount,
    ];
    assertEquals(fee(ownDrawFee(GOODBODY_OWN)), ["self_arranged", 50]);
    assertEquals(fee(ownDrawFee({ own: 0 })), ["self_arranged", null]);
    for (const routes of [GOODBODY_CLINIC, LML_KIT, { kit: 0, own: 0 }, {}])
      assertEquals(fee(ownDrawFee(routes)), [null, null]);
    assertEquals(fee(collectionFee(LOLA_PANEL)), ["self_arranged", 35]);
    assertEquals(fee(collectionFee(LOLA_KIT)), ["none", 0]);
    assertEquals(fee(collectionFee({ clinic: 35 })), ["fixed", 35]);
  },
);

Deno.test("the total adds only a fee nobody can avoid", () => {
  assertEquals(listingTotal(100, collectionFee(LOLA_PANEL)), 100);
  assertEquals(listingTotal(100, collectionFee({ clinic: 35 })), 135);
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
  for (const [routes, sample, line] of [
    [{ kit: 0 }, "Finger-prick", "Home finger-prick kit"],
    [{ kit: 0 }, "Stool", "Home stool kit"],
    [{ kit: 0 }, null, "Home kit"],
    [
      LOLA_KIT,
      "Finger-prick or venous",
      "Home finger-prick kit, clinic visit or nurse home visit",
    ],
    [
      LOLA_PANEL,
      "Venous",
      "Clinic visit, nurse home visit or your own blood draw",
    ],
    [GOODBODY_CLINIC, "Venous", "Clinic visit or nurse home visit"],
    [{ clinic: 35 }, "Venous", "Clinic visit"],
    [{}, null, null],
  ] as const)
    assertEquals(collectionMethod(routes, sample), line);
});
