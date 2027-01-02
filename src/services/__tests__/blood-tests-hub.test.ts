import { describe, expect, it } from "vitest";
import { collectionRoutes, type RouteOffer } from "@/lib/collection-routes";
import {
  summariseHub,
  turnaroundLabel,
  type HubViewRow,
} from "@/services/blood-tests-hub";

const offer = (
  route: RouteOffer["route"],
  total: number | null,
  cost: RouteOffer["cost"] = "included",
  fee: number | null = 0,
): RouteOffer => ({
  route,
  label: route === "home_kit" ? "At-home finger-prick kit" : route,
  cost,
  fee,
  total,
});
/** The routes of a kit, from the listing's own words for its sample. */
const kitFor = (sample_type_raw: string | null, price: number) =>
  collectionRoutes(
    { provider_id: "x", price, home_kit_available: true, sample_type_raw },
    [
      {
        provider_id: "x",
        route: "home_kit",
        fee_type: "none",
        fee_amount: null,
      },
    ],
  );
const ownDraw = (total: number) =>
  offer("self_arranged", total, "not_included", null);

let seq = 0;
/** A home kit row; `total` sets its all-in price. */
const view = ({
  total = 39,
  ...overrides
}: Partial<HubViewRow> & { total?: number }): HubViewRow => ({
  id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
  provider_id: "medichecks",
  test_name: "Vitamin D Blood Test",
  price: total,
  collection_routes: [offer("home_kit", total)],
  collection_fee_note: null,
  biomarker_count: 1,
  turnaround_days_text: "Results in 2 working days",
  sample_type: "finger_prick",
  url: "https://example.test/vitamin-d",
  price_checked_at: "2026-12-23T06:00:00Z",
  ...overrides,
});

const groupKeys = (rows: HubViewRow[]) =>
  summariseHub(rows, []).groups.map((group) => group.key);

describe("summariseHub", () => {
  it("keeps the cheapest test per provider, lowest all-in price first", () => {
    const hub = summariseHub(
      [
        view({ provider_id: "medichecks", total: 45 }),
        view({ provider_id: "medichecks", total: 39 }),
        view({ provider_id: "randox", total: 46 }),
        view({ provider_id: "clinilabs", total: 65 }),
      ],
      [],
    );
    const group = hub.groups.find((g) => g.key === "vitamin-d");
    expect(group?.rows.map((r) => [r.provider, r.total])).toEqual([
      ["Medichecks", 39],
      ["Randox Health", 46],
      ["Clinilabs", 65],
    ]);
  });

  it("shows at most five providers in a table", () => {
    const providers = [
      "medichecks",
      "randox",
      "clinilabs",
      "goodbody-clinic",
      "lola-health",
      "medical-diagnosis",
    ];
    const hub = summariseHub(
      providers.map((provider_id, i) => view({ provider_id, total: 40 + i })),
      [],
    );
    const rows = hub.groups.find((g) => g.key === "vitamin-d")?.rows ?? [];
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.providerId)).not.toContain("medical-diagnosis");
  });

  it("needs two providers before it shows a table", () => {
    expect(groupKeys([view({}), view({ total: 50 })])).toEqual([]);
  });

  it("ranks the price that covers the draw, and names a provider that states none", () => {
    const hub = summariseHub(
      [
        // £19 on paper, but the buyer arranges the draw: ranked at the clinic price.
        view({
          provider_id: "medichecks",
          price: 19,
          sample_type: "venous",
          collection_fee_note: "This price does not cover the blood draw.",
          collection_routes: [
            ownDraw(19),
            offer("clinic", 54, "added", 35),
            offer("home_visit", 78, "added", 59),
          ],
        }),
        view({
          provider_id: "clinilabs",
          price: 30,
          collection_routes: [offer("clinic", null, "not_stated", null)],
        }),
        view({
          provider_id: "lola-health",
          price: 20,
          collection_routes: [ownDraw(20)],
        }),
        view({ provider_id: "randox", total: 41 }),
      ],
      [],
    );
    const group = hub.groups.find((g) => g.key === "vitamin-d");
    expect(
      group?.rows.map((r) => [
        r.provider,
        r.total,
        r.collection,
        r.sample,
        r.priceNote,
      ]),
    ).toEqual([
      ["Randox Health", 41, "At-home kit", "Finger-prick", null],
      [
        "Medichecks",
        54,
        "Clinic visit",
        "Venous blood draw",
        "£19 test + £35 clinic visit",
      ],
    ]);
    expect(group?.leftOut).toEqual(["Clinilabs", "Lola Health"]);
    // The provider's note is about its cheapest route, which is not this one.
    expect(hub.feeNotes).toEqual([]);
  });

  it("keeps 'from' on a lowest collection fee", () => {
    const hub = summariseHub(
      [
        view({
          provider_id: "clinilabs",
          price: 35,
          collection_routes: [offer("clinic", 65, "from", 30)],
        }),
        view({ provider_id: "randox" }),
      ],
      [],
    );
    expect(hub.groups[0].rows.map((r) => [r.total, r.isFrom])).toEqual([
      [39, false],
      [65, true],
    ]);
  });

  it("needs two all-in prices before it shows a table", () => {
    expect(
      groupKeys([
        view({
          provider_id: "medichecks",
          collection_routes: [ownDraw(39)],
        }),
        view({ provider_id: "randox" }),
      ]),
    ).toEqual([]);
  });

  it("names no provider when every price is all-in", () => {
    const hub = summariseHub(
      [view({ provider_id: "medichecks" }), view({ provider_id: "randox" })],
      [],
    );
    expect(hub.groups[0]?.leftOut).toEqual([]);
  });

  it("leaves out non-blood samples, unknown providers and unpriced rows", () => {
    const hub = summariseHub(
      [
        view({ provider_id: "medichecks" }),
        view({ provider_id: "randox", sample_type: "urine" }),
        view({ provider_id: "clinilabs", url: null }),
        view({ provider_id: "lola-health", total: 0 }),
        view({ provider_id: "not-a-provider" }),
        view({ provider_id: "goodbody-clinic", sample_type: null }),
      ],
      [],
    );
    expect(hub.groups).toEqual([]);
  });

  it("counts full body panels only from 20 biomarkers with a general health name", () => {
    const keys = groupKeys([
      view({
        provider_id: "goodbody-clinic",
        test_name: "General Health Blood Test",
        biomarker_count: 20,
        total: 69,
      }),
      view({
        provider_id: "medichecks",
        test_name: "Essential Blood Test",
        biomarker_count: 38,
        total: 89,
      }),
      view({
        provider_id: "randox",
        test_name: "Cold, Cough and Flu Test",
        biomarker_count: 22,
        total: 84,
      }),
      view({
        provider_id: "lola-health",
        test_name: "General Health Mini",
        biomarker_count: 12,
        total: 40,
      }),
    ]);
    expect(keys).toEqual(["full-body"]);
    const hub = summariseHub(
      [
        view({
          provider_id: "goodbody-clinic",
          test_name: "General Health Blood Test",
          biomarker_count: 20,
          total: 69,
        }),
        view({
          provider_id: "medichecks",
          test_name: "Essential Blood Test",
          biomarker_count: 38,
          total: 89,
        }),
        view({
          provider_id: "randox",
          test_name: "Cold, Cough and Flu Test",
          biomarker_count: 22,
          total: 84,
        }),
      ],
      [],
    );
    expect(hub.groups[0].rows.map((r) => r.provider)).toEqual([
      "Goodbody Clinic",
      "Medichecks",
    ]);
  });

  it("keeps thyroid tables to thyroid function tests", () => {
    const hub = summariseHub(
      [
        view({
          provider_id: "medichecks",
          test_name: "Underactive Thyroid Levothyroxine Monitoring Blood Test",
          biomarker_count: 2,
          total: 35,
        }),
        view({
          provider_id: "medichecks",
          test_name: "Thyroid Function Blood Test",
          biomarker_count: 3,
          total: 39,
        }),
        view({
          provider_id: "lola-health",
          test_name: "Thyroid & Hormonal Function",
          biomarker_count: 10,
          total: 30,
        }),
        view({
          provider_id: "randox",
          test_name: "Thyroid Function Quickdraw Test",
          biomarker_count: 5,
          sample_type: "capillary",
          total: 46,
          collection_routes: kitFor(
            "Capillary blood (QuickDraw upper-arm device)",
            46,
          ),
        }),
      ],
      [],
    );
    const rows = hub.groups.find((g) => g.key === "thyroid")?.rows ?? [];
    expect(rows.map((r) => [r.testName, r.total])).toEqual([
      ["Thyroid Function Blood Test", 39],
      ["Thyroid Function Quickdraw Test", 46],
    ]);
    expect(rows[1].sample).toBe("QuickDraw upper-arm device");
  });

  it("links each row to the test's canonical id address", () => {
    const hub = summariseHub(
      [
        view({
          id: "aaaaaaaa-0000-4000-8000-000000000001",
          provider_id: "randox-health",
        }),
        view({ provider_id: "medichecks", total: 50 }),
      ],
      [],
    );
    expect(hub.groups[0].rows[0].href).toBe(
      "/provider/randox/tests/aaaaaaaa-0000-4000-8000-000000000001",
    );
  });

  it("dates the check from the rows shown and lists each fee note once", () => {
    const note = "Medical Diagnosis list a £24 phlebotomy service fee.";
    const hub = summariseHub(
      [
        view({
          provider_id: "medical-diagnosis",
          total: 58,
          collection_fee_note: note,
          price_checked_at: "2026-12-22T23:50:00Z",
        }),
        view({
          provider_id: "medichecks",
          total: 39,
          price_checked_at: "2026-12-23T06:10:00Z",
        }),
        view({
          provider_id: "medical-diagnosis",
          test_name: "Lipid Profile",
          biomarker_count: 6,
          total: 58,
          collection_fee_note: note,
        }),
        view({
          provider_id: "goodbody-clinic",
          test_name: "Cholesterol Blood Test",
          biomarker_count: 6,
          total: 49,
        }),
      ],
      [],
    );
    expect(hub.checkedFrom).toBe("2026-12-22T23:50:00Z");
    expect(hub.checkedTo).toBe("2026-12-23T06:10:00Z");
    expect(hub.feeNotes).toEqual([{ provider: "Medical Diagnosis", note }]);
  });

  it("counts listed tests and the providers behind them", () => {
    const hub = summariseHub(
      [],
      ["medichecks", "randox-health", "randox", "unknown", null],
    );
    expect(hub.totalTests).toBe(5);
    expect(hub.providerCount).toBe(2);
  });
});

describe("turnaroundLabel", () => {
  it.each([
    ["Results in 3 working days (estimated)", "3 working days (estimated)"],
    ["Same Day", "Same day"],
    ["Results typically within 2 days", "2 days"],
    [null, "Not stated"],
    // Words with no time in them, as the cards treat them.
    ["results", "Not stated"],
  ])("%s reads as %s", (input, expected) => {
    expect(turnaroundLabel(input)).toBe(expected);
  });
});

describe("the count in a hub table", () => {
  it("keeps the provider's own words, and a bare number otherwise", () => {
    const hub = summariseHub(
      [
        view({
          provider_id: "randox",
          test_name: "General Health",
          biomarker_count: 150,
          count_label: "Up to 150 biomarkers",
          total: 40,
        }),
        view({
          provider_id: "clinilabs",
          test_name: "General Health",
          biomarker_count: 35,
          count_label: null,
          total: 50,
        }),
      ],
      [],
    );
    const rows = hub.groups.find((g) => g.key === "full-body")?.rows ?? [];
    expect(rows.map((r) => r.countLabel ?? r.biomarkerCount)).toEqual([
      "Up to 150 biomarkers",
      35,
    ]);
  });

  it("names a kit's sample only when the listing's own words do", () => {
    // Medichecks, 01/01/2027: "Blood" with a kit and a clinic is "multiple".
    const sampleOf = (raw: string | null) =>
      summariseHub(
        [
          view({
            provider_id: "medichecks",
            sample_type: "multiple",
            total: 40,
            collection_routes: kitFor(raw, 40),
          }),
          view({ provider_id: "clinilabs", total: 50 }),
        ],
        [],
      ).groups[0]!.rows[0]!.sample;
    expect(sampleOf("Blood")).toBe("Not stated");
    expect(sampleOf("Venous")).toBe("Not stated");
    expect(sampleOf(null)).toBe("Not stated");
    expect(sampleOf("Finger-prick or venous")).toBe("Finger-prick");
    expect(sampleOf("Tasso device")).toBe("Capillary blood");
  });
});
