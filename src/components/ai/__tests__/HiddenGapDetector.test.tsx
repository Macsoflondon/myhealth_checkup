import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { GapDetectorResult } from "@/api/supabase/gapDetector.api";
import { endAiConsent, setAiConsent } from "@/lib/ai/ai-consent";
import { TestProviders } from "@/test/test-providers";
import HiddenGapDetector from "../HiddenGapDetector";

const invoke = vi.hoisted(() => vi.fn());
// The live price rows: the clinic costs £35 on top of the £49 test.
vi.mock("@/integrations/supabase/client", () => {
  const rows: Record<string, unknown[]> = {
    unified_provider_tests: [
      {
        id: "thyroid-test",
        provider_id: "example",
        price: 49,
        sample_type: "venous",
        clinic_visit_available: true,
      },
    ],
    provider_collection_fee_rules: [
      {
        provider_id: "example",
        route: "clinic_only",
        fee_type: "fixed",
        fee_amount: 35,
      },
    ],
  };
  const answer = (table: string) =>
    Promise.resolve({ data: rows[table] ?? [], error: null });
  return {
    supabase: {
      functions: { invoke },
      from: (table: string) => ({
        select: () => Object.assign(answer(table), { in: () => answer(table) }),
      }),
    },
  };
});

const area = (id: string, name: string) => ({
  id,
  name,
  status: "extra" as const,
  explanation: `${name} explained.`,
  tests: [
    {
      id: `${id}-test`,
      name: `${name} Blood Test`,
      provider: "Example Lab",
      providerId: "example",
      measures: "Measures TSH.",
    },
  ],
});
const RESULT: GapDetectorResult = {
  source: "ai",
  urgentAdvice: null,
  summary: "You told us you feel cold.",
  nhsChecks: [{ name: "Cervical screening", detail: "Every 5 years." }],
  first: [area("thyroid", "Thyroid")],
  others: [area("liver", "Liver")],
  covered: 3,
  total: 14,
  doctorAdvice: "Speak to your GP.",
  medicalDisclaimer: "Not medical advice.",
};

function submit(soldOut: string[] = []) {
  window.scrollTo = vi.fn();
  render(
    <TestProviders soldOut={soldOut}>
      <HiddenGapDetector />
    </TestProviders>,
  );
  fireEvent.change(screen.getByLabelText("Age"), { target: { value: "42" } });
  fireEvent.change(screen.getByLabelText("Gender"), {
    target: { value: "female" },
  });
  const words = screen.getByLabelText(/Health conditions or concerns/);
  fireEvent.change(words, { target: { value: "always cold" } });
  expect(words).toHaveAccessibleDescription(
    /do not store your answers.*Claude, made by Anthropic.*do not type your name/,
  );
  fireEvent.click(screen.getByRole("button", { name: "Show my gaps" }));
}

describe("HiddenGapDetector", () => {
  // The box itself is tested in ai-consent-tools.test.tsx.
  beforeEach(() => {
    invoke.mockReset();
    setAiConsent("anthropic", true);
  });
  afterEach(endAiConsent);

  it.each(["thyroid-test", "liver-test"])(
    "marks %s when its provider has sold it out, priced or not",
    async (id) => {
      const area = id === "liver-test" ? RESULT.others : RESULT.first;
      invoke.mockResolvedValue({
        data: { ...RESULT, first: area, others: [] },
        error: null,
      });
      submit([id]);
      expect(
        await screen.findByText("Sold out at the provider"),
      ).toBeInTheDocument();
    },
  );

  it("needs no account and shows areas, NHS checks and listed tests", async () => {
    invoke.mockResolvedValue({ data: RESULT, error: null });
    submit();
    expect(
      await screen.findByText("Areas to look at first"),
    ).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith("hidden-gap-detector", {
      body: {
        age: 42,
        gender: "female",
        lifestyle: null,
        lastCheckupYears: null,
        existingConditions: "always cold",
      },
      // Beside the database, wherever the visitor is.
      region: "eu-west-2",
    });
    expect(screen.getByText("Cervical screening")).toBeInTheDocument();
    for (const written of ["You told us you feel cold.", "Thyroid explained."])
      expect(screen.getByText(written)).toHaveAttribute(
        "data-no-translate",
        "true",
      );
    expect(screen.getByText(/covered 3 of these 14 areas/)).toBeInTheDocument();
    expect(screen.getByText(/^AI \(Claude/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Thyroid Blood Test/ }),
    ).toHaveAttribute("href", "/provider/example/tests/thyroid-test");
    // The live price, with the way of giving a sample that it covers.
    expect(await screen.findByText("£84.00")).toBeInTheDocument();
    expect(screen.getByText("Clinic blood draw")).toBeInTheDocument();
    expect(screen.getByText("£49 test + £35 clinic visit")).toBeInTheDocument();
    // Nothing on the page scores the person or ranks how urgent they are.
    expect(document.body.textContent).not.toMatch(/priority|coverage|\d%/i);

    fireEvent.click(screen.getByRole("button", { name: "Change my answers" }));
    expect(screen.getByLabelText("Age")).toHaveValue(42);
  });

  it("puts urgent advice first and offers no tests with it", async () => {
    invoke.mockResolvedValue({
      data: {
        ...RESULT,
        source: "rules",
        urgentAdvice: "Call 999.",
        first: [],
        others: [],
        covered: 0,
        nhsChecks: [],
      },
      error: null,
    });
    submit();
    expect(await screen.findByText(/Call 999/)).toBeInTheDocument();
    expect(screen.queryByText("Areas to look at first")).toBeNull();
    expect(screen.queryByRole("link", { name: /Blood Test/ })).toBeNull();
  });

  it("shows the function's own message, or a plain one, when it fails", async () => {
    invoke.mockResolvedValueOnce({
      data: null,
      error: {
        context: Response.json(
          { error: "Please wait a minute." },
          { status: 429 },
        ),
      },
    });
    submit();
    expect(await screen.findByRole("alert", { name: "" })).toBeDefined();
    expect(await screen.findByText("Please wait a minute.")).toBeVisible();

    invoke.mockResolvedValueOnce({ data: { odd: true }, error: null });
    fireEvent.click(screen.getByRole("button", { name: "Show my gaps" }));
    expect(await screen.findByText(/could not run just now/)).toBeVisible();
    expect(screen.getByLabelText("Age")).toHaveValue(42);
  });
});
