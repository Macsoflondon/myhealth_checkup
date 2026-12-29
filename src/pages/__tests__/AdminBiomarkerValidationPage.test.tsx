import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderControl } from "@/test/render-control";

const api = vi.hoisted(() => ({ rpc: vi.fn(), labels: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: api.rpc,
    from: () => ({ select: () => ({ is: () => ({ in: api.labels }) }) }),
  },
}));

import AdminBiomarkerValidationPage from "../AdminBiomarkerValidationPage";

const row = (id: string, issue: string, over: object = {}) => ({
  id,
  provider_id: "randox",
  test_name: `Test ${id}`,
  category: null,
  biomarker_count: null,
  biomarkers_list: null,
  url: "https://example.com/t",
  scraped_at: "2026-12-29T00:00:00Z",
  updated_at: "2026-12-29T00:00:00Z",
  issue,
  ...over,
});

beforeEach(() => {
  api.rpc.mockReset();
  api.labels.mockReset();
  api.labels.mockResolvedValue({
    data: [{ provider_test_id: "4", raw_label: "Zorbium" }],
    error: null,
  });
});

describe("Biomarker validation tab", () => {
  it("counts one biomarker as one biomarker", async () => {
    api.rpc.mockResolvedValue({
      data: [row("1", "no_list", { biomarker_count: 1 })],
      error: null,
    });
    renderControl(<AdminBiomarkerValidationPage />);
    expect(
      await screen.findByText("We show 1 biomarker and name none of them."),
    ).toBeInTheDocument();
  });

  it("lists every kind of gap, a test with no list and no count included", async () => {
    api.rpc.mockResolvedValue({
      data: [
        row("1", "no_list"),
        row("2", "count_mismatch", {
          biomarker_count: 5,
          biomarkers_list: ["Iron", "Ferritin"],
        }),
        row("3", "placeholder_label", {
          provider_id: "clinilabs",
          biomarkers_list: ["1 Biomarker"],
        }),
        row("4", "unresolved_labels", { biomarkers_list: ["Zorbium"] }),
      ],
      error: null,
    });
    renderControl(<AdminBiomarkerValidationPage />);
    expect(await screen.findByText("4 of 4 shown")).toBeInTheDocument();
    expect(
      screen.getByText("We hold no list and no count for this test."),
    ).toBeInTheDocument();
    expect(screen.getByText("We show 5 and name 2.")).toBeInTheDocument();
    expect(
      screen.getByText("The list holds only: 1 Biomarker."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Not in the library: Zorbium."),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Provider"), {
      target: { value: "clinilabs" },
    });
    expect(screen.getByText("1 of 4 shown")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Gap"), {
      target: { value: "no_list" },
    });
    expect(
      screen.getByText("No test matches these filters"),
    ).toBeInTheDocument();
  });

  it("reads the names used before the migration", async () => {
    api.rpc.mockResolvedValue({
      data: [row("1", "missing_list"), row("2", "empty_list")],
      error: null,
    });
    renderControl(<AdminBiomarkerValidationPage />);
    expect(await screen.findAllByText("No list")).toHaveLength(4);
  });

  it("does not say there are no gaps when the read failed", async () => {
    api.rpc.mockResolvedValue({
      data: null,
      error: { message: "Admin access required", code: "42501" },
    });
    renderControl(<AdminBiomarkerValidationPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/two-step code/);
    expect(screen.queryByText("No gaps")).toBeNull();
    expect(screen.queryByText("Tests with a gap")).toBeNull();
  });

  it("says there are no gaps when none were found", async () => {
    api.rpc.mockResolvedValue({ data: [], error: null });
    renderControl(<AdminBiomarkerValidationPage />);
    expect(await screen.findByText("No gaps")).toBeInTheDocument();
  });
});
