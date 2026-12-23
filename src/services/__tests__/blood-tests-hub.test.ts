import { describe, expect, it } from "vitest";
import {
  priceNote,
  summariseHub,
  turnaroundLabel,
  type HubViewRow,
} from "@/services/blood-tests-hub";

let seq = 0;
const view = (overrides: Partial<HubViewRow>): HubViewRow => ({
  id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
  provider_id: "medichecks",
  test_name: "Vitamin D Blood Test",
  price: 39,
  total_expected_cost: 39,
  collection_fee_type: "none",
  collection_fee_note: null,
  clinical_review_type: null,
  clinical_review_fee: null,
  biomarker_count: 1,
  turnaround_days_text: "Results in 2 working days",
  sample_type: "finger_prick",
  home_kit_available: true,
  clinic_visit_available: false,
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
        view({ provider_id: "medichecks", total_expected_cost: 45 }),
        view({ provider_id: "medichecks", total_expected_cost: 39 }),
        view({ provider_id: "randox", total_expected_cost: 46 }),
        view({ provider_id: "clinilabs", total_expected_cost: "65.00" }),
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
      providers.map((provider_id, i) =>
        view({ provider_id, total_expected_cost: 40 + i }),
      ),
      [],
    );
    const rows = hub.groups.find((g) => g.key === "vitamin-d")?.rows ?? [];
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.providerId)).not.toContain("medical-diagnosis");
  });

  it("needs two providers before it shows a table", () => {
    expect(groupKeys([view({}), view({ total_expected_cost: 50 })])).toEqual(
      [],
    );
  });

  it("ranks only all-in prices and names providers whose prices leave out the draw", () => {
    const hub = summariseHub(
      [
        // Cheaper on paper, but the buyer arranges the draw or the fee varies.
        view({
          provider_id: "medichecks",
          collection_fee_type: "self_arranged",
          price: 19,
          total_expected_cost: 19,
        }),
        view({
          provider_id: "clinilabs",
          collection_fee_type: "varies",
          price: 30,
          total_expected_cost: 30,
        }),
        // Lola sells both kinds, so its all-in test is ranked.
        view({
          provider_id: "lola-health",
          collection_fee_type: "self_arranged",
          price: 20,
          total_expected_cost: 20,
        }),
        view({
          provider_id: "lola-health",
          price: 50,
          total_expected_cost: 50,
        }),
        view({ provider_id: "randox", price: 41, total_expected_cost: 41 }),
      ],
      [],
    );
    const group = hub.groups.find((g) => g.key === "vitamin-d");
    expect(
      group?.rows.map((r) => [r.provider, r.total, r.priceIsAllIn]),
    ).toEqual([
      ["Randox Health", 41, true],
      ["Lola Health", 50, true],
    ]);
    expect(group?.leftOut).toEqual(["Clinilabs", "Medichecks"]);
  });

  it("needs two all-in prices before it shows a table", () => {
    expect(
      groupKeys([
        view({
          provider_id: "medichecks",
          collection_fee_type: "self_arranged",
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
        view({ provider_id: "lola-health", total_expected_cost: 0 }),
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
        total_expected_cost: 69,
      }),
      view({
        provider_id: "medichecks",
        test_name: "Essential Blood Test",
        biomarker_count: 38,
        total_expected_cost: 89,
      }),
      view({
        provider_id: "randox",
        test_name: "Cold, Cough and Flu Test",
        biomarker_count: 22,
        total_expected_cost: 84,
      }),
      view({
        provider_id: "lola-health",
        test_name: "General Health Mini",
        biomarker_count: 12,
        total_expected_cost: 40,
      }),
    ]);
    expect(keys).toEqual(["full-body"]);
    const hub = summariseHub(
      [
        view({
          provider_id: "goodbody-clinic",
          test_name: "General Health Blood Test",
          biomarker_count: 20,
          total_expected_cost: 69,
        }),
        view({
          provider_id: "medichecks",
          test_name: "Essential Blood Test",
          biomarker_count: 38,
          total_expected_cost: 89,
        }),
        view({
          provider_id: "randox",
          test_name: "Cold, Cough and Flu Test",
          biomarker_count: 22,
          total_expected_cost: 84,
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
          total_expected_cost: 35,
        }),
        view({
          provider_id: "medichecks",
          test_name: "Thyroid Function Blood Test",
          biomarker_count: 3,
          total_expected_cost: 39,
        }),
        view({
          provider_id: "lola-health",
          test_name: "Thyroid & Hormonal Function",
          biomarker_count: 10,
          total_expected_cost: 30,
        }),
        view({
          provider_id: "randox",
          test_name: "Thyroid Function Quickdraw Test",
          biomarker_count: 5,
          sample_type: "capillary",
          total_expected_cost: 46,
        }),
      ],
      [],
    );
    const rows = hub.groups.find((g) => g.key === "thyroid")?.rows ?? [];
    expect(rows.map((r) => [r.testName, r.total])).toEqual([
      ["Thyroid Function Blood Test", 39],
      ["Thyroid Function Quickdraw Test", 46],
    ]);
    expect(rows[1].sample).toBe("Capillary (home device)");
  });

  it("links each row to the test's canonical id address", () => {
    const hub = summariseHub(
      [
        view({
          id: "aaaaaaaa-0000-4000-8000-000000000001",
          provider_id: "randox-health",
        }),
        view({ provider_id: "medichecks", total_expected_cost: 50 }),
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
          total_expected_cost: 58,
          collection_fee_note: note,
          price_checked_at: "2026-12-22T23:50:00Z",
        }),
        view({
          provider_id: "medichecks",
          total_expected_cost: 39,
          price_checked_at: "2026-12-23T06:10:00Z",
        }),
        view({
          provider_id: "medical-diagnosis",
          test_name: "Lipid Profile",
          biomarker_count: 6,
          total_expected_cost: 58,
          collection_fee_note: note,
        }),
        view({
          provider_id: "goodbody-clinic",
          test_name: "Cholesterol Blood Test",
          biomarker_count: 6,
          total_expected_cost: 49,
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

describe("priceNote", () => {
  it("breaks a collection fee out of the all-in price", () => {
    expect(
      priceNote(
        view({
          price: "34",
          total_expected_cost: "58.00",
          collection_fee_type: "fixed",
        }),
        58,
      ),
    ).toBe("£34 test + £24 fee");
  });

  it("names a required doctor's review", () => {
    expect(
      priceNote(
        view({
          price: 175,
          total_expected_cost: 234.99,
          clinical_review_type: "included",
          clinical_review_fee: 59.99,
        }),
        234.99,
      ),
    ).toBe("£175 test + £59.99 doctor's review");
  });

  it("flags a blood draw the buyer arranges", () => {
    expect(priceNote(view({ collection_fee_type: "self_arranged" }), 39)).toBe(
      "Blood draw not included",
    );
  });

  it("says nothing when the all-in price is the test price", () => {
    expect(priceNote(view({}), 39)).toBeNull();
  });
});

describe("turnaroundLabel", () => {
  it.each([
    ["Results in 3 working days (estimated)", "3 working days (estimated)"],
    ["Same Day", "Same day"],
    ["Results typically within 2 days", "2 days"],
    [null, "Not stated"],
  ])("%s reads as %s", (input, expected) => {
    expect(turnaroundLabel(input)).toBe(expected);
  });
});
