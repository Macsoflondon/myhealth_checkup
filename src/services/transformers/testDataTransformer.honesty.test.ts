import { describe, expect, it } from "vitest";
import { TestDataTransformer, type LiveTestRow } from "./testDataTransformer";

/**
 * What the compare pages show about a test comes from its listed row.
 *
 * Until 31/12/2026 this transformer typed an accreditation list for five
 * providers (Medichecks "UKAS" and "CQC", Lola Health "CQC" and so on), gave
 * each test a "popularity" of 85, 75, 65 or 50 from words in its name,
 * guessed biomarkers from words in the description, priced a test with no
 * price at 0 and labelled a test with no category "General".
 */
const row = (over: Partial<LiveTestRow> = {}): LiveTestRow => ({
  id: "t-1",
  test_name: "Thyroid and Vitamin D Blood Test",
  provider_id: "medichecks",
  category: "Thyroid",
  price: 49,
  collection_routes: null,
  url: "https://provider.example/thyroid",
  description:
    "Checks TSH, T3 and T4 with vitamin D, cholesterol and testosterone.",
  ...over,
});

describe("TestDataTransformer honesty", () => {
  it("carries no accreditation, whatever the provider and whatever flags the row holds", () => {
    for (const provider_id of [
      "medichecks",
      "goodbody-clinic",
      "randox",
      "london-medical-laboratory",
      "lola-health",
    ]) {
      const flagged = {
        ...row({ provider_id }),
        lab_ukas_accredited: true,
        lab_cqc_regulated: true,
        lab_iso15189: true,
      };
      const result = TestDataTransformer.transformSingle(flagged);
      expect(result).not.toBeNull();
      expect(result).not.toHaveProperty("accreditations");
      expect(JSON.stringify(result)).not.toMatch(/UKAS|CQC|ISO 15189/);
    }
  });

  it("scores no popularity from the words in a test's name", () => {
    const result = TestDataTransformer.transformSingle(row());
    expect(result).not.toHaveProperty("popularityScore");
  });

  it("guesses no biomarkers from the description", () => {
    const result = TestDataTransformer.transformSingle(row());
    expect(result?.features).not.toHaveProperty("bioMarkers");
    expect(result?.biomarkersList).toEqual([]);
    expect(result?.biomarkerCount).toBe(0);
  });

  it("keeps the listed biomarkers and the stored count", () => {
    const result = TestDataTransformer.transformSingle(
      row({
        biomarkers_list: ["TSH", { value: "Free T4" }],
        biomarker_count: 5,
      }),
    );
    expect(result?.biomarkersList).toEqual(["TSH", "Free T4"]);
    expect(result?.biomarkerCount).toBe(5);
  });

  it("leaves a test with no price out, and never prices it at 0", () => {
    expect(
      TestDataTransformer.transformSingle(row({ price: null })),
    ).toBeNull();
    const listed = TestDataTransformer.transformMultiple([
      row({ id: "a", price: null }),
      row({ id: "b", price: 20 }),
      row({ id: "c", price: Number.NaN }),
    ]);
    expect(listed.map((test) => [test.id, test.price])).toEqual([["b", 20]]);
  });

  it("makes up no category for a test without one", () => {
    expect(
      TestDataTransformer.transformSingle(row({ category: null }))?.category,
    ).toBe("");
    expect(TestDataTransformer.transformSingle(row())?.category).toBe(
      "Thyroid",
    );
  });
});
