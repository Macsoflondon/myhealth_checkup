import { describe, expect, it } from "vitest";
import {
  matchTests,
  onePerProvider,
  testMarkers,
  testSex,
  type CatalogueTest,
  type MatchRequest,
} from "../../../../supabase/functions/_shared/test-match";

let next = 0;
const row = (
  provider: string,
  name: string,
  cost: number,
  markers: string[],
  over: Partial<CatalogueTest> = {},
): CatalogueTest => ({
  id: `id-${String(++next).padStart(3, "0")}`,
  test_name: name,
  provider_id: provider,
  provider_name: provider,
  price: cost,
  total_expected_cost: cost,
  collection_fee_type: "fixed",
  collection_fee_amount: null,
  collection_fee_note: null,
  category_primary: "general-health",
  biomarker_count: markers.length,
  sample_type: "venous",
  home_kit_available: true,
  clinic_visit_available: true,
  biomarkers_list: markers,
  is_addon: false,
  ...over,
});

const THYROID = [
  "Thyroid Stimulating Hormone (TSH)",
  "Free T3",
  "Free Thyroxine (FT4)",
  "Thyroid peroxidase antibodies",
];
const FULL = [
  ...THYROID,
  "Haemoglobin",
  "Ferritin",
  "Alanine Aminotransferase (ALT)",
  "Creatinine",
  "Total cholesterol",
  "HbA1c",
  "Vitamin D (25-OH)",
  "Active B12",
  "Folate - serum",
  "hs-CRP",
];

// Names and marker spellings follow real listings from December 2026.
const CATALOGUE: CatalogueTest[] = [
  row("medichecks", "Thyroid Function with Antibodies Blood Test", 65, THYROID),
  row("clinilabs", "Thyroid Function with Antibodies Blood Test", 95, THYROID),
  row(
    "goodbody-clinic",
    "Thyroid Function Blood Test",
    59,
    THYROID.slice(0, 3),
  ),
  row("medichecks", "Advanced Thyroid Function Blood Test", 89, [
    ...THYROID,
    "Ferritin",
    "Vitamin D",
  ]),
  row("medichecks", "Advanced Well Man Blood Test", 159, FULL),
  row("medichecks", "Advanced Well Woman Blood Test", 159, FULL),
  row("lola-health", "Core Health 45", 125, FULL),
  row(
    "london-health-company",
    "PSA (Prostate-Specific Antigen) Blood Test",
    29.99,
    ["Prostate specific antigen (PSA)"],
  ),
  row("medichecks", "Menopause Blood Test", 69, [
    "FSH",
    "LH",
    "Oestradiol",
    "TSH",
  ]),
  row("clinilabs", "Essential Female Hormone Blood Test", 105, [
    "FSH",
    "LH",
    "Oestradiol",
    "Prolactin",
    "Progesterone",
    "Testosterone",
    "SHBG",
  ]),
  row("medichecks", "qFIT Bowel Cancer Screening Test", 55, ["qFIT"]),
  row("goodbody-clinic", "Helicobacter Pylori Blood Test", 105, ["H. pylori"]),
  row("medichecks", "6-in-1 STI Blood and Urine Test", 199, [
    "Chlamydia trachomatis",
    "Neisseria gonorrhoea",
    "Syphilis antibodies",
    "HIV-1 and HIV-2 antibodies",
  ]),
  row("randox", "The Complete STI Screen", 180, []),
  row("medichecks", "Diabetes (HbA1c) Blood Test", 35, [
    "Haemoglobin A1c (HBA1c)",
  ]),
  row("clinilabs", "Advanced Diabetes Test", 85, ["HbA1c", "Glucose"]),
  row(
    "medichecks",
    "Lyme Disease (Borrelia burgdorferi) Antibodies Blood Test",
    99,
    ["Borrelia Ab"],
  ),
  row("randox", "Coeliac Disease Test", 108, ["Tissue Transglutaminase IgA"]),
  row("lola-health", "Ferritin", 12, ["Ferritin"], { is_addon: true }),
  row("medichecks", "Ferritin Blood Test", 39, ["Ferritin"], {
    clinic_visit_available: false,
  }),
  row("clinilabs", "Ferritin Blood Test", 65, ["Ferritin"], {
    home_kit_available: false,
  }),
];

const ask = (text: string, over: Partial<MatchRequest> = {}) =>
  matchTests({ text, sex: null, method: null, ...over }, CATALOGUE);
const names = (text: string, over: Partial<MatchRequest> = {}, limit = 3) =>
  onePerProvider(ask(text, over).ranked, limit).map(
    ({ test }) => `${test.provider_id}: ${test.test_name}`,
  );

describe("matching a request to tests", () => {
  it("puts thyroid tests first for a thyroid question, not a large panel", () => {
    expect(names("Thyroid . Yes . Thyroid function", { sex: "male" })).toEqual([
      "medichecks: Thyroid Function with Antibodies Blood Test",
      "clinilabs: Thyroid Function with Antibodies Blood Test",
      "goodbody-clinic: Thyroid Function Blood Test",
    ]);
  });

  it("finds tests the old keyword groups missed", () => {
    expect(names("I want to check for an STI")[0]).toBe(
      "medichecks: 6-in-1 STI Blood and Urine Test",
    );
    // Sold by name with no marker list: still found.
    expect(names("I want to check for an STI")).toContain(
      "randox: The Complete STI Screen",
    );
    expect(names("diabetes risk, my dad has type 2")[0]).toContain("Diabetes");
    expect(
      names("Bowel . I have seen blood in my poo", { sex: "male" }),
    ).toEqual(["medichecks: qFIT Bowel Cancer Screening Test"]);
  });

  it("matches a rare word in a test's own name", () => {
    expect(names("lyme disease after a tick bite")).toEqual([
      "medichecks: Lyme Disease (Borrelia burgdorferi) Antibodies Blood Test",
    ]);
  });

  it("orders equal matches by the price with the sample taken, never by provider or popularity", () => {
    const { ranked } = ask("ferritin");
    const ferritin = ranked.filter(({ test }) =>
      test.test_name.startsWith("Ferritin"),
    );
    expect(ferritin.map(({ cost }) => cost)).toEqual([39, 65]);
    const dearer = CATALOGUE.map((test) =>
      test.test_name === "Ferritin Blood Test" &&
      test.provider_id === "medichecks"
        ? { ...test, total_expected_cost: 80 }
        : test,
    );
    expect(
      matchTests({ text: "ferritin", sex: null, method: null }, dearer)
        .ranked.filter(({ test }) => test.test_name.startsWith("Ferritin"))
        .map(({ cost }) => cost),
    ).toEqual([65, 80]);
  });

  it("does not take haemoglobin in urine for a blood count", () => {
    const urine = row(
      "lola-health",
      "Urinalysis",
      65,
      ["Haemoglobin", "Glucose"],
      {
        sample_type: "urine",
      },
    );
    expect([...testMarkers(urine)]).toEqual([]);
    expect([...testMarkers({ ...urine, sample_type: "venous" })]).toEqual([
      "blood_count",
      "glucose",
    ]);
  });

  it("counts the blood draw when a price leaves it out", () => {
    const own = (provider: string, cost: number, draw: number | null) =>
      row(provider, "Ferritin Blood Test", cost, ["Ferritin"], {
        collection_fee_type: "self_arranged",
        collection_fee_amount: draw,
      });
    const rows = [
      own("no-draw-price", 10, null),
      // The provider states no fee for its draw, so its price is not whole.
      row("unstated", "Ferritin Blood Test", 12, ["Ferritin"], {
        collection_fee_type: "varies",
      }),
      own("own-draw", 40, 35),
      row("whole", "Ferritin Blood Test", 60, ["Ferritin"]),
    ];
    const costs = (text: string) =>
      matchTests({ text, sex: null, method: null }, rows).ranked.map(
        ({ test, cost }) => [test.provider_id, cost],
      );
    expect(costs("ferritin")).toEqual([
      ["whole", 60],
      ["own-draw", 75],
      ["no-draw-price", null],
      ["unstated", null],
    ]);
    expect(costs("ferritin under £65")).toEqual([["whole", 60]]);
  });

  it("never suggests an add-on, an unpriced test or a zero price", () => {
    const { ranked } = matchTests(
      { text: "ferritin", sex: null, method: null },
      [
        ...CATALOGUE,
        row("randox", "Ferritin Test", 0, ["Ferritin"]),
        row("randox", "Ferritin Kit", 1, ["Ferritin"], {
          price: null,
          total_expected_cost: null,
        }),
      ],
    );
    expect(ranked.every(({ cost }) => (cost ?? 0) > 0)).toBe(true);
    expect(ranked.some(({ test }) => test.is_addon)).toBe(false);
  });

  it("leaves out tests for the other sex", () => {
    const woman = ask("general health check", { sex: "female" }).ranked;
    expect(woman.map(({ test }) => test.test_name)).toContain(
      "Advanced Well Woman Blood Test",
    );
    expect(woman.map(({ test }) => test.test_name)).not.toContain(
      "Advanced Well Man Blood Test",
    );
    // Without a stated sex, a test that suits anyone comes first.
    expect(names("general health check")[0]).toBe(
      "lola-health: Core Health 45",
    );
    // The words themselves can say it.
    expect(names("perimenopause")[0]).toBe("medichecks: Menopause Blood Test");
  });

  it("suggests one test from each provider", () => {
    const picked = onePerProvider(ask("thyroid").ranked, 5);
    expect(new Set(picked.map(({ test }) => test.provider_id)).size).toBe(
      picked.length,
    );
  });

  it("keeps to a stated way of taking the sample and a stated limit", () => {
    expect(names("ferritin", { method: "clinic" })[0]).toBe(
      "clinilabs: Ferritin Blood Test",
    );
    expect(names("ferritin", { method: "home" })[0]).toBe(
      "medichecks: Ferritin Blood Test",
    );
    expect(names("thyroid test under £60")).toEqual([
      "goodbody-clinic: Thyroid Function Blood Test",
    ]);
    // A limit nothing meets does not empty the answer.
    expect(names("thyroid test under £5")).toHaveLength(3);
  });

  it("falls back to general checks and says it did not understand", () => {
    for (const text of ["asdf qwerty", "hello", "???"]) {
      const result = ask(text);
      expect(result.understood).toBe(false);
      expect(result.topics).toEqual([]);
      expect(result.ranked.length).toBeGreaterThan(0);
    }
    expect(ask("thyroid").understood).toBe(true);
  });

  it("copes with an empty catalogue and broken rows", () => {
    expect(
      matchTests({ text: "thyroid", sex: null, method: null }, []).ranked,
    ).toEqual([]);
    expect(
      matchTests({ text: "hello", sex: null, method: null }, []).ranked,
    ).toEqual([]);
    const odd = row("randox", "Thyroid Function Test", 60, [], {
      biomarkers_list: { a: 1 },
      biomarker_count: null,
    });
    expect(
      matchTests({ text: "thyroid", sex: null, method: null }, [odd]).ranked,
    ).toHaveLength(1);
  });
});

describe("reading a listing", () => {
  it("knows the same marker under each provider's spelling", () => {
    for (const label of [
      "TSH",
      "Thyroid-Stimulating Hormone (TSH)",
      "Thyroid Stimulating Hormone",
    ])
      expect(
        testMarkers({ test_name: "X", biomarkers_list: [label] }).has("tsh"),
      ).toBe(true);
    expect(
      testMarkers({
        test_name: "X",
        biomarkers_list: ["Anti-Müllerian Hormone (AMH)"],
      }).has("amh"),
    ).toBe(true);
  });

  it("does not confuse markers that share words", () => {
    const only = (label: string) => [
      ...testMarkers({ test_name: "X", biomarkers_list: [label] }),
    ];
    expect(only("Haemoglobin A1c (HBA1c)")).toEqual(["hba1c"]);
    expect(only("Apolipoprotein A1")).toEqual([]);
    expect(only("Lipoprotein (a)")).toEqual(["lpa"]);
    expect(only("Dihydrotestosterone")).toEqual([]);
    expect(only("Insulin Like Growth Factor 1 (IGF-1)")).toEqual([]);
    expect(only("Glucose 6 phosphate dehydrogenase")).toEqual([]);
  });

  it("reads who a test is sold to from its name", () => {
    expect(testSex("Advanced Female Hormone Blood Test")).toBe("female");
    expect(testSex("Blood Test for Male Cyclists")).toBe("male");
    expect(testSex("Women’s Ultimate At Home Blood Test")).toBe("female");
    expect(testSex("Thyroid Function Blood Test")).toBeNull();
    // Named for both: suits anyone.
    expect(testSex("Male and Female Hormone Test")).toBeNull();
  });
});
