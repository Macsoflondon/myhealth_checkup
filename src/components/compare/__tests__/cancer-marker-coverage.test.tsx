import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  CancerBiomarkerGroup,
  isForCancerType,
  markerCoverage,
} from "@/components/compare/CancerBiomarkerGroup";
import {
  CANCER_BIOMARKERS,
  CANCER_TYPES,
} from "@/data/compare/cancerBiomarkers";
import type { EnhancedTestData } from "@/types/comparison";

const included = (biomarkersList: string[]) =>
  CANCER_BIOMARKERS.filter(
    (marker) =>
      markerCoverage(
        { biomarkersList, biomarkerCount: biomarkersList.length },
        marker,
      ) === "included",
  ).map((marker) => marker.id);

describe("the cancers a test is shown under", () => {
  const groups = (
    testName: string,
    biomarkersList: string[] | null = null,
    description = "",
  ) =>
    CANCER_TYPES.filter(
      (type) =>
        type.id !== "all" &&
        isForCancerType(
          { testName, biomarkersList, description } as EnhancedTestData,
          type,
        ),
    ).map((type) => type.id);

  it.each([
    // Tests as listed on 01/01/2027.
    ["Prostate PSA Blood Test", ["Prostate Specific Antigen"], ["prostate"]],
    ["CA 125 (Ovary)", ["Cancer Antigen 125 (CA 125)"], ["ovarian"]],
    ["qFIT Bowel Cancer Screening Test", ["qFIT"], ["bowel"]],
    ["Breast & Ovarian Cancer Risk", ["BRCA1"], ["ovarian", "breast"]],
    [
      "Tumour Markers (Male) Blood Test",
      [
        "Carcino Embryonic Antigen (CEA)",
        "Alphafetoprotein level (AFP)",
        "Prostate specific antigen (PSA)",
      ],
      ["prostate", "bowel", "breast", "liver", "multi"],
    ],
  ])("%s", (name, list, ids) => {
    expect(groups(name, list)).toEqual(ids);
  });

  it("are not read from a word inside another or from a passing mention", () => {
    expect(
      groups(
        "HPV Home Test",
        ["HPV 16"],
        "A full panel with the benefit of comprehensive pharmaceutical care for your liver.",
      ),
    ).toEqual([]);
    expect(
      groups("TruCheck", null, "TruCheck Intelli is a multi-cancer test."),
    ).toEqual(["multi"]);
  });
});

describe("the cancer markers a test is said to include", () => {
  it("claims none for a panel that names none", () => {
    // Each of these once matched a word of "CA 19-9", "CA 15-3" or "Free PSA".
    expect(
      included([
        "Calcium",
        "Adjusted Calcium",
        "Free T4",
        "Free Testosterone",
        "Adrenal Cancer",
        "Folic acid",
        "Haemoglobin",
      ]),
    ).toEqual([]);
  });

  it.each([
    // Names as listed on 31/12/2026.
    [["PSA - total"], ["psa-total"]],
    [["Total PSA"], ["psa-total"]],
    [["Prostate Specific Antigen"], ["psa-total"]],
    [["Free PSA"], ["psa-free"]],
    [["Free prostate specific antigen"], ["psa-free"]],
    [["Prostate-Specific Antigen Free (fPSA)"], ["psa-free"]],
    [["PSA ratio", "PSA/Free PSA (FPSA) Ratio"], []],
    [["Prostate Cancer Risk Score (Male Only)"], []],
    [["OV monitor (CA 125)"], ["ca125"]],
    [["Cancer Antigen 125 (CA 125)"], ["ca125"]],
    [["GI monitor (CA 199)"], ["ca19-9"]],
    [["CA 15-3"], ["ca15-3"]],
    [["Carcino Embryonic Antigen (CEA)"], ["cea"]],
    [["Alphafetoprotein level (AFP)"], ["afp"]],
    [["Alpha-Fetoprotein (AFP)"], ["afp"]],
    [["qFIT"], ["fit"]],
    [["Haemoglobin (hidden blood in stool)"], ["fit"]],
    [["Haemoglobin (faecal, quantitative)"], ["fit"]],
  ])("%j", (list, ids) => {
    expect(included(list)).toEqual(ids);
  });

  it("does not say a marker is missing when the list is missing or incomplete", () => {
    const [psa] = CANCER_BIOMARKERS;
    for (const test of [
      { biomarkersList: null, biomarkerCount: null },
      { biomarkersList: [], biomarkerCount: 740 },
      { biomarkersList: ["Calcium"], biomarkerCount: 40 },
    ])
      expect(markerCoverage(test, psa!)).toBe("not_stated");
    expect(
      markerCoverage({ biomarkersList: ["Calcium"], biomarkerCount: 1 }, psa!),
    ).toBe("not_listed");
  });

  it("says it in words, not by colour or picture alone", () => {
    const test = (id: string, biomarkersList: string[] | null) =>
      ({
        id,
        provider: id,
        biomarkersList,
        biomarkerCount: biomarkersList?.length ?? null,
      }) as EnhancedTestData;
    render(
      <CancerBiomarkerGroup
        cancerTypeFilter="ovarian"
        selectedTests={[
          test("One", ["CA 125"]),
          test("Two", ["Calcium"]),
          test("Three", null),
        ]}
      />,
    );
    expect(screen.getByText("Included")).toBeTruthy();
    expect(screen.getByText("Not listed")).toBeTruthy();
    expect(screen.getByText("Not stated")).toBeTruthy();
  });

  it("names each test, so two of one provider can be told apart", () => {
    const test = (id: string, testName: string) =>
      ({
        id,
        testName,
        provider: "Clinilabs",
        biomarkersList: null,
        biomarkerCount: null,
      }) as unknown as EnhancedTestData;
    render(
      <CancerBiomarkerGroup
        selectedTests={[test("a", "PSA test"), test("b", "CA 125 test")]}
        cancerTypeFilter="ovarian"
      />,
    );
    expect(screen.getAllByText("PSA test").length).toBeGreaterThan(0);
    expect(screen.getAllByText("CA 125 test").length).toBeGreaterThan(0);
    // The label was pink on the same pink: nobody could read it.
    const badge = screen.getAllByText("Ovarian")[0]!;
    const [ground] = badge.className.match(/(?<= |^)bg-([\w-]+)/) ?? [];
    expect(badge.className).not.toContain(ground!.replace("bg-", " text-"));
  });
});
