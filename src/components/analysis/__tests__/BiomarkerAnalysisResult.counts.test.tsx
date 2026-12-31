import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  BiomarkerAnalysisResult,
  type AnalysisResult,
} from "../BiomarkerAnalysisResult";

const result = (
  status: AnalysisResult["biomarkerAnalysis"][number]["status"],
): AnalysisResult => ({
  medicalDisclaimer: "Not medical advice.",
  overallSummary: "What each marker measures.",
  biomarkerAnalysis: [
    { name: "Ferritin", value: 12, unit: "µg/L", status, explanation: "Iron." },
  ],
  whenToSeeDoctor: "Speak to your GP.",
});

describe("BiomarkerAnalysisResult", () => {
  it("shows no count of normal readings when no reading was judged", () => {
    render(<BiomarkerAnalysisResult result={result("unknown")} />);
    expect(screen.getByText("Ferritin")).toBeInTheDocument();
    for (const label of ["Normal", "Borderline", "Needs Attention"])
      expect(screen.queryByText(label)).not.toBeInTheDocument();
  });

  it("still counts the readings an older saved answer judged", () => {
    render(<BiomarkerAnalysisResult result={result("low")} />);
    expect(screen.getByText("Needs Attention")).toBeInTheDocument();
  });
});
