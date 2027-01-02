import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderControl } from "@/test/render-control";

const db = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: db.rpc },
}));

import AdminAffiliatePage from "../AdminAffiliatePage";

beforeEach(() => {
  db.rpc.mockReset();
  db.rpc.mockResolvedValue({
    data: {
      totals: {
        clicks: 3,
        conversions: 0,
        conversion_rate: 0,
        commission_gbp: 0,
        order_value_gbp: 0,
      },
      by_provider: [],
      by_placement: [],
    },
    error: null,
  });
});

// jsdom's File has no text().
const upload = (text: string) =>
  fireEvent.change(screen.getByLabelText("CSV file"), {
    target: {
      files: [
        Object.assign(new File([text], "report.csv"), {
          text: () => Promise.resolve(text),
        }),
      ],
    },
  });

describe("Affiliate imports", () => {
  it("names a reversed range and does not ask for its figures", async () => {
    renderControl(<AdminAffiliatePage />);
    await screen.findByText("Conversion rate");
    const calls = db.rpc.mock.calls.length;
    fireEvent.change(screen.getByLabelText("From"), {
      target: { value: "2099-01-01" },
    });
    expect(screen.getByRole("alert").textContent).toBe(
      "Choose a From date on or before the To date.",
    );
    expect(screen.queryByText("No data for this range.")).toBeNull();
    expect(screen.queryByText("Conversion rate")).toBeNull();
    expect(db.rpc.mock.calls.length).toBe(calls);
  });

  it("counts every problem in a file and lists the first 20", async () => {
    renderControl(<AdminAffiliatePage />);
    // 25 rows with the same fault, so the messages differ only by row number,
    // and one good row.
    upload(
      [
        "provider,reference,date",
        ...Array.from({ length: 25 }, () => "medichecks,,01/02/2026"),
        "medichecks,R1,01/02/2026",
      ].join("\n"),
    );
    expect(
      await screen.findByText(/25 problems were found in this file\./),
    ).toBeTruthy();
    expect(screen.getByText(/The first 20 are listed\./)).toBeTruthy();
    expect(screen.getAllByText(/no reference\./)).toHaveLength(20);
    await waitFor(() => expect(screen.getByText(/1 row ready/)).toBeTruthy());
  });

  it("reads the chosen file again when its provider is chosen after it", async () => {
    renderControl(<AdminAffiliatePage />);
    const provider = screen.getByLabelText("Provider for this file");
    upload("reference,date\nR1,01/02/2026");
    expect(await screen.findByText(/Choose a provider/)).toBeTruthy();
    fireEvent.change(provider, { target: { value: "medichecks" } });
    expect(await screen.findByText(/1 row ready/)).toBeTruthy();
    expect(screen.queryByText(/Choose a provider/)).toBeNull();
    // The rows follow the provider on screen, not the one chosen before it.
    fireEvent.change(provider, { target: { value: "lola-health" } });
    fireEvent.click(screen.getByRole("button", { name: "Import rows" }));
    expect(screen.getByRole("alertdialog").textContent).toContain(
      "Lola Health.",
    );
    const figures = await db.rpc();
    db.rpc.mockImplementation((name: string) =>
      Promise.resolve(
        name === "import_affiliate_conversions"
          ? { data: { imported: 1, matched: 0, unmatched: 1 }, error: null }
          : figures,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Import rows" }));
    expect(
      (await screen.findByRole("status", { name: "Import result" }))
        .textContent,
    ).toContain("Imported 1 row:");
    expect(db.rpc).toHaveBeenCalledWith("import_affiliate_conversions", {
      p_rows: [expect.objectContaining({ provider_id: "lola-health" })],
    });
  });

  it("names the reversals that had no sale to reverse", async () => {
    renderControl(<AdminAffiliatePage />);
    fireEvent.change(screen.getByLabelText("Provider for this file"), {
      target: { value: "medichecks" },
    });
    upload("reference,date,commission\nR1-R,01/02/2026,-5");
    fireEvent.click(await screen.findByRole("button", { name: "Import rows" }));
    const figures = await db.rpc();
    const answer = { imported: 1, matched: 0, unmatched: 1 };
    db.rpc.mockImplementation((name: string) =>
      Promise.resolve(
        name === "import_affiliate_conversions"
          ? { data: { ...answer, reversals_alone: ["R1-R"] }, error: null }
          : figures,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Import rows" }));
    expect(
      (await screen.findByRole("status", { name: "Import result" }))
        .textContent,
    ).toContain(
      "1 reversed row has a reference that no imported sale has: R1-R. It took nothing off a total. A sale imported under another reference still counts.",
    );
  });
});
