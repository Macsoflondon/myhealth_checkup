import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Answers like the REST service: at most 1,000 rows, whatever was asked. */
const server = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  fails: false,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      let [from, to] = [0, 999];
      const query = {
        select: () => query,
        order: () => query,
        range: (a: number, b: number) => {
          [from, to] = [a, Math.min(b, a + 999)];
          return query;
        },
        then: (resolve: (value: unknown) => unknown) =>
          resolve(
            server.fails
              ? { data: null, error: new Error("down") }
              : { data: server.rows.slice(from, to + 1), error: null },
          ),
      };
      return query;
    },
  },
}));

import { endAiConsent, setAiConsent } from "@/lib/ai/ai-consent";
import { fetchBiomarkersLibrary } from "@/hooks/useBiomarkersLibrary";
import { BiomarkerInputForm, COMMON_PANELS } from "../BiomarkerInputForm";

const row = (name: string, unit: string | null, synonyms: string[] = []) => ({
  id: `id-${name}`,
  biomarker_name: name,
  biomarker_code: name.toUpperCase().replace(/\W+/g, "_"),
  category: "Hormones",
  unit_of_measurement: unit,
  synonyms,
});

/** 1,709 names in name order, as the live view holds them. */
const library = () => [
  ...Array.from({ length: 1000 }, (_, i) =>
    row(`A marker ${String(i).padStart(4, "0")}`, "g/L", ["Testosterone-like"]),
  ),
  row("Total Testosterone", "nmol/L", ["Testosterone"]),
  row("TSH", "mU/L"),
  row("Zinc", null),
  ...Array.from({ length: 706 }, (_, i) =>
    row(`Zz marker ${String(i).padStart(4, "0")}`, "g/L"),
  ),
];

const show = async (onSubmit = vi.fn()) => {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <BiomarkerInputForm onSubmit={onSubmit} isLoading={false} />
    </QueryClientProvider>,
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "+ Thyroid Panel" }),
    ).toBeEnabled(),
  );
  return onSubmit;
};

const pick = async (search: string, name: string) => {
  fireEvent.click(screen.getByRole("combobox", { name: /biomarker 1/i }));
  fireEvent.change(await screen.findByPlaceholderText("Search biomarkers..."), {
    target: { value: search },
  });
  fireEvent.click(await screen.findByText(name));
};

describe("BiomarkerInputForm", () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    server.rows = library();
    server.fails = false;
    // The box itself is tested in ai-consent-tools.test.tsx.
    setAiConsent("google", true);
  });
  afterEach(endAiConsent);

  it("reads the whole library, past the first 1,000 rows", async () => {
    expect(await fetchBiomarkersLibrary()).toHaveLength(1709);
  });

  it("finds a name after row 1,000 and keeps it beside its unit", async () => {
    const onSubmit = await show();
    await pick("testosterone", "Total Testosterone");
    expect(
      screen.getByRole("combobox", { name: "Biomarker 1: Total Testosterone" }),
    ).toHaveTextContent("Total Testosterone");
    expect(screen.getByLabelText("Unit for Total Testosterone")).toHaveValue(
      "nmol/L",
    );
    fireEvent.change(screen.getByLabelText("Value for Total Testosterone"), {
      target: { value: "0" },
    });
    const submit = screen.getByRole("button", { name: "Analyse My Results" });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith(
      [{ biomarkerName: "Total Testosterone", value: 0, unit: "nmol/L" }],
      undefined,
      undefined,
    );
  });

  it("does not keep the last biomarker's unit for one that has none", async () => {
    await show();
    await pick("TSH", "TSH");
    await pick("zinc", "Zinc");
    expect(screen.getByLabelText("Unit for Zinc")).toHaveValue("");
  });

  it("adds a panel from the keyboard's own control, with units", async () => {
    await show();
    const panel = screen.getByRole("button", { name: "+ Thyroid Panel" });
    panel.focus();
    expect(panel).toHaveFocus();
    fireEvent.click(panel);
    expect(screen.getByLabelText("Unit for TSH")).toHaveValue("mU/L");
    expect(
      screen.getByRole("button", { name: "Remove TSH" }),
    ).toBeInTheDocument();
  });

  it("says the library could not be loaded, not that nothing matched", async () => {
    server.fails = true;
    await show();
    fireEvent.click(screen.getByRole("combobox", { name: /biomarker 1/i }));
    expect(
      await screen.findByText(/could not load the biomarkers/),
    ).toBeInTheDocument();
  });

  it("names each panel marker as the library does", () => {
    // Three names had no entry in the library (SELECT, 31/12/2026).
    const names = COMMON_PANELS.flatMap((panel) => panel.biomarkers);
    for (const old of ["Red Blood Cells", "Bilirubin", "Fasting Glucose"])
      expect(names).not.toContain(old);
  });
});
