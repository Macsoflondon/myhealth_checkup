import { describe, expect, it } from "vitest";
import { providerDescriptionExcerpt } from "./provider-description-excerpt";

describe("providerDescriptionExcerpt", () => {
  it("keeps up to two complete opening provider sentences verbatim", () => {
    const source =
      "Measures total cholesterol, HDL and LDL. Uses a finger-prick sample. Return it to the laboratory.";
    expect(providerDescriptionExcerpt(source)).toBe(
      "Measures total cholesterol, HDL and LDL. Uses a finger-prick sample.",
    );
  });
  it("uses one sentence when the second would make the excerpt lengthy", () => {
    const first = "Measures cholesterol levels.";
    expect(
      providerDescriptionExcerpt(
        `${first} ${"Detailed provider information ".repeat(15)}.`,
      ),
    ).toBe(first);
  });
  it("never cuts a long sentence or changes its wording", () => {
    const source = `${"Provider wording ".repeat(25)}ends here.`;
    expect(providerDescriptionExcerpt(source)).toBe(source);
  });
  it("does not invent a description when provider text is unavailable", () => {
    expect(providerDescriptionExcerpt(null)).toBe("");
    expect(providerDescriptionExcerpt("  ")).toBe("");
  });
  it("preserves line breaks and punctuation inside the excerpt", () => {
    expect(
      providerDescriptionExcerpt(
        "Measures HDL.\nUses a sample.\nMore information.",
      ),
    ).toBe("Measures HDL.\nUses a sample.");
  });
});
