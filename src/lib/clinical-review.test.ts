import { describe, expect, it } from "vitest";
import { clinicalReviewCell, clinicalReviewNote } from "./clinical-review";

const note = (test: Parameters<typeof clinicalReviewNote>[0]) =>
  clinicalReviewNote(test, "Lola Health");

describe("the clinical review section of a test page", () => {
  it("shows a review the provider's page states", () => {
    expect(note({ gp_review_included: true })).toEqual({
      label: "Clinical review included",
      description: "Lola Health says a clinician reviews your results.",
    });
  });

  it("shows nothing when the page states none: the column no longer defaults to true", () => {
    expect(note({ gp_review_included: null })).toBeNull();
    expect(note({})).toBeNull();
    expect(
      note({
        gp_review_included: null,
        clinical_review_type: null,
        clinical_review_fee: null,
      }),
    ).toBeNull();
    // A fee of nothing is not a review.
    expect(
      note({ gp_review_included: null, clinical_review_fee: 0 }),
    ).toBeNull();
  });

  it("shows nothing when the page says there is no review", () => {
    expect(note({ gp_review_included: false })).toBeNull();
    // Lola's TruAge page says so. An older record must not overrule it.
    expect(
      note({ gp_review_included: false, clinical_review_type: "included" }),
    ).toBeNull();
    expect(
      note({ gp_review_included: true, clinical_review_type: "not_included" }),
    ).toBeNull();
    expect(note({ clinical_review_type: "not_available" })).toBeNull();
  });

  it("shows a recorded review type and fee as before", () => {
    expect(note({ clinical_review_type: "included" })?.label).toBe(
      "Clinical review included",
    );
    expect(
      note({ clinical_review_type: "optional", clinical_review_fee: 59.99 }),
    ).toEqual({
      label: "Clinical review available",
      description: "Lola Health offers a clinical review for £59.99 more.",
    });
    expect(note({ clinical_review_fee: 20 })?.description).toBe(
      "Lola Health offers a clinical review for £20 more.",
    );
    expect(note({ clinical_review_type: "optional" })).toEqual({
      label: "Clinical review available",
      description: "Ask Lola Health what its clinical review costs.",
    });
    // A paid review beside a page that says the test itself has none.
    expect(
      note({
        gp_review_included: false,
        clinical_review_type: "optional",
        clinical_review_fee: 59.99,
      })?.label,
    ).toBe("Clinical review available");
  });

  it("never claims more than was read", () => {
    for (const test of [
      { gp_review_included: true },
      { clinical_review_type: "included" },
    ])
      expect(note(test)?.description).not.toMatch(/no extra cost|commentary/i);
  });
});

describe("a comparison table's review cell", () => {
  it.each([
    [{ gp_review_included: true }, "Included"],
    [{ clinical_review_type: "included" }, "Included"],
    [{ clinical_review_type: "gp_included" }, "Included"],
    [{ gp_review_included: false }, "Not included"],
    [
      { gp_review_included: false, clinical_review_type: "included" },
      "Not included",
    ],
    [{ clinical_review_type: "not_available" }, "Not included"],
    [
      { clinical_review_type: "optional", clinical_review_fee: 49 },
      "Optional (+£49)",
    ],
    [{ clinical_review_type: "optional", clinical_review_fee: 0 }, "Optional"],
    [{ gp_review_included: null }, undefined],
    [{ clinical_review_fee: 0 }, undefined],
    [{}, undefined],
    [null, undefined],
  ])("%o reads %s", (facts, label) => {
    expect(clinicalReviewCell(facts)?.label).toBe(label);
  });
});
