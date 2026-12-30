import { describe, expect, it } from "vitest";
import { measuredLabel, measurementNoun } from "./measured-label";

describe("measuredLabel", () => {
  it("counts biomarkers", () => {
    expect(
      measuredLabel({
        biomarker_count: 51,
        biomarkers_list: Array.from({ length: 51 }, (_, i) => `Marker ${i}`),
      }),
    ).toBe("51 biomarkers");
    expect(
      measuredLabel({ biomarker_count: 1, biomarkers_list: ["PSA"] }),
    ).toBe("1 biomarker");
  });

  it("uses the stored count when the list names fewer entries", () => {
    // 24 HPV types listed as three entries.
    expect(
      measuredLabel({
        biomarker_count: 24,
        biomarkers_list: ["HPV 16", "HPV 18", "22 other high-risk HPV types"],
      }),
    ).toBe("24 biomarkers");
  });

  it("names what the count counts", () => {
    expect(
      measuredLabel({
        biomarker_count: 18,
        measurement_type: "cancers",
        biomarkers_list: ["Liver Cancer", "Thyroid Cancer"],
      }),
    ).toBe("18 cancer types");
    expect(
      measuredLabel({ biomarker_count: 295, category: "Allergy Testing" }),
    ).toBe("295 allergens");
    expect(
      measuredLabel({ biomarker_count: 3, measurement_type: "conditions" }),
    ).toBe("3 conditions");
  });

  it("shows the provider's own entry for a panel it has not itemised", () => {
    expect(
      measuredLabel({
        biomarker_count: 1,
        biomarkers_list: ["Full Blood Count (FBC) + Differential"],
      }),
    ).toBe("Full Blood Count (FBC) + Differential");
  });

  it("is null when the provider publishes nothing", () => {
    expect(measuredLabel({})).toBeNull();
    expect(
      measuredLabel({ biomarker_count: 0, biomarkers_list: [] }),
    ).toBeNull();
    expect(measuredLabel({ biomarker_count: null })).toBeNull();
  });
});

describe("measurementNoun", () => {
  it("defaults to biomarkers", () => {
    expect(measurementNoun(null, "General Health").plural).toBe("biomarkers");
    expect(measurementNoun("BIOMARKERS", null).caption).toBe("Measured");
  });

  it("reads allergy tests from the category", () => {
    expect(measurementNoun(null, "Allergy & Intolerance").plural).toBe(
      "allergens",
    );
  });
});
