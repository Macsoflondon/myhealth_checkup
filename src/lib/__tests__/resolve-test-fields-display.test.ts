import { describe, expect, it } from "vitest";
import {
  describeBiomarkers,
  isPanelEntry,
  parseCollection,
  resolveCollection,
  resolveTurnaround,
  sanitiseTurnaroundText,
  stripCollectionFeeText,
  turnaroundInDays,
  turnaroundSortDays,
} from "@/lib/resolve-test-fields";

describe("describeBiomarkers", () => {
  it("lists panel entries instead of counting them", () => {
    const list = ["Full Blood Count (FBC) + Differential", "ESR"];
    expect(isPanelEntry(list[0])).toBe(true);
    expect(isPanelEntry("ESR")).toBe(false);
    expect(
      describeBiomarkers({ biomarker_count: 2, biomarkers_list: list }),
    ).toEqual({
      count: null,
      label: "Full Blood Count (FBC) + Differential + ESR",
    });
  });
  it("counts a normal 15-item list", () => {
    const list = [
      "Haemoglobin",
      "Haematocrit",
      "RBC",
      "MCV",
      "MCH",
      "MCHC",
      "RDW",
      "WBC",
      "Neutrophils",
      "Lymphocytes",
      "Monocytes",
      "Eosinophils",
      "Basophils",
      "Platelets",
      "MPV",
    ];
    expect(
      describeBiomarkers({ biomarker_count: 15, biomarkers_list: list }),
    ).toEqual({
      count: 15,
      label: "15 biomarkers",
    });
  });
  it("handles an empty list", () => {
    expect(describeBiomarkers({ biomarkers_list: [] })).toEqual({
      count: null,
      label: "Not stated by provider",
    });
  });
  it("matches names ending in profile or panel", () => {
    expect(isPanelEntry("Liver Profile")).toBe(true);
    expect(isPanelEntry("Thyroid panel")).toBe(true);
    expect(isPanelEntry("UK allergy panel")).toBe(true);
  });
  it("ignores profile or panel inside a longer phrase", () => {
    expect(isPanelEntry("Cholesterol, part of lipid profile")).toBe(false);
    expect(isPanelEntry("Ferritin and iron profile")).toBe(false);
    expect(isPanelEntry("Panel review")).toBe(false);
  });
  it("44-entry list with one FBC entry", () => {
    const list = [
      "Full Blood Count (FBC)",
      ...Array.from({ length: 43 }, (_, i) => `Marker ${i + 1}`),
    ];
    expect(
      describeBiomarkers({ biomarker_count: 44, biomarkers_list: list }),
    ).toEqual({
      count: null,
      label: "44 tests listed, including 1 panel",
    });
  });
  it("18-entry list with two panel entries", () => {
    const list = [
      "Liver Profile",
      "Kidney panel",
      ...Array.from({ length: 16 }, (_, i) => `Marker ${i + 1}`),
    ];
    expect(describeBiomarkers({ biomarkers_list: list })).toEqual({
      count: null,
      label: "18 tests listed, including 2 panels",
    });
  });
  it("singular label for one marker", () => {
    expect(
      describeBiomarkers({ biomarker_count: 1, biomarkers_list: ["Ferritin"] })
        .label,
    ).toBe("1 biomarker");
  });
});

describe("parseCollection", () => {
  it.each([
    ["Blood", "Blood"],
    ["Venous blood", "Venous draw"],
    ["Finger-prick blood", "At-home kit"],
    ["Finger-prick or Venous", "At-home kit & venous draw"],
    ["Capillary blood (QuickDraw upper-arm device)", "At-home kit"],
    ["Nail clipping", "At-home kit"],
    ["Saliva", "At-home kit"],
  ])("%s → %s", (input, label) => {
    expect(parseCollection(input).label).toBe(label);
  });
  it("resolveCollection never treats bare blood as venous", () => {
    expect(resolveCollection({ sample_type: "Blood" })).toBe("Blood sample");
  });
  it("resolveCollection says Not stated for a row that states nothing, whoever the provider is", () => {
    // A typed line per provider used to fill the gap: "Venous (clinic)" for
    // Goodbody Clinic, London Medical Laboratory and Randox, where 29 of 67,
    // 20 of 37 and 17 of 44 listed tests are home kits.
    for (const row of [
      {},
      { collection_method: null, sample_type: null },
      { collection_method: "  ", sample_type: "" },
    ])
      expect(resolveCollection(row)).toBe("Not stated");
  });
});

describe("stripCollectionFeeText", () => {
  it("removes stale phlebotomy fee wording", () => {
    const raw =
      "In-clinic appointment — venous blood draw (phlebotomy fee £21)";
    expect(stripCollectionFeeText(raw)).toBe(
      "In-clinic appointment — venous blood draw",
    );
    expect(resolveCollection({ collection_method: raw })).not.toMatch(/£/);
  });
});

describe("turnaround", () => {
  it.each([
    [
      "Results in 2 working days (estimated)",
      "Results in 2 working days (estimated)",
    ],
    [
      "Results in 2 Working Days](https://provider.example/test",
      "Results in 2 Working Days",
    ],
    ["3 days (from the lab) - ", "3 days (from the lab)"],
    ["3 days)", "3 days"],
    ["Results in 5 days (see https://provider.example)", "Results in 5 days"],
    ["2-3 working days;", "2-3 working days"],
    [" ( ", null],
    ["", null],
    [null, null],
  ])("tidies %j without cutting a closing bracket", (text, tidy) => {
    expect(sanitiseTurnaroundText(text)).toBe(tidy);
  });

  it("says that a time is not stated, and never gives a provider's usual one", () => {
    expect(resolveTurnaround({})).toBe("Not stated");
    expect(resolveTurnaround({ turnaround_days_text: " " })).toBe("Not stated");
    // No time in the words, so the cards show none.
    expect(resolveTurnaround({ turnaround_days_text: "results" })).toBe(
      "Not stated",
    );
    expect(
      resolveTurnaround({ turnaround_days_text: "Within 2 working days" }),
    ).toBe("Within 2 working days");
    expect(
      resolveTurnaround({ turnaround_days_text: "Same-day results" }),
    ).toBe("Same-day results");
  });

  it.each([
    ["Same Day", 0.5],
    ["Next day results", 1],
    ["Results in 4 hours", 4 / 24],
    ["24-48 hours", 2],
    ["Results in 3\u20135 working days", 7],
    ["Results in 1 working day", 1.4],
    ["Results typically within 7 days", 7],
    ["Results in 1-2 weeks", 14],
    ["results", null],
    ["Not stated", null],
    [undefined, null],
  ])("reads %j as %j days", (text, days) => {
    expect(turnaroundInDays(text)).toBe(days);
  });

  it("puts a test with no stated time last, in a stable order", () => {
    expect(
      ["Not stated", "5 Days", "Same Day", null, "Results in 4 hours"].sort(
        (a, b) => turnaroundSortDays(a) - turnaroundSortDays(b),
      ),
    ).toEqual(["Results in 4 hours", "Same Day", "5 Days", "Not stated", null]);
  });
});
