import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderControl } from "@/test/render-control";
import { summariseComparison } from "@/lib/admin/biomarker-comparison";

const api = vi.hoisted(() => ({
  audit: vi.fn(),
  archive: vi.fn(),
  status: vi.fn(),
  request: vi.fn(),
  apply: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/api/supabase/biomarkerAudit.api", () => ({
  fetchBiomarkerAudit: api.audit,
  fetchArchivedAudit: api.archive,
}));
vi.mock("@/api/supabase/priceSync.api", () => ({
  fetchPriceSyncStatus: api.status,
  requestPriceSync: api.request,
}));
vi.mock("@/lib/admin/biomarker-apply.functions", () => ({
  applyProviderBiomarkerList: api.apply,
}));

import AdminBiomarkerAuditPage from "../AdminBiomarkerAuditPage";

const RUN = "3f0c1c53-6a5a-4c0e-9f0b-0d7a5f0b1a11";
const TEST = "21bae3dd-ded2-4c54-861e-163c8e1f2e75";
const syncRow = (provider_id: string, active_tests: number) => ({
  provider_id,
  active_tests,
  last_cycle: {
    status: "success",
    started_at: "2026-12-29T00:16:00Z",
    finished_at: "2026-12-29T00:28:00Z",
  },
  next_scheduled_at: null,
  queued_jobs: 0,
  next_job_at: null,
  last_requested_at: null,
  last_request_failed_jobs: 0,
  last_request_failure: null,
});
const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AdminBiomarkerAuditPage />
    </QueryClientProvider>,
  );

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.status.mockResolvedValue([
    syncRow("medical-diagnosis", 151),
    syncRow("sports-blood-tests", 12),
  ]);
});

describe("Biomarker audit tab", () => {
  it("shows today's older runs as not compared, with the last sync and what they flagged", async () => {
    api.audit.mockResolvedValue({
      ...summariseComparison(
        ["medical-diagnosis", "sports-blood-tests"],
        [
          {
            id: RUN,
            provider_id: "medical-diagnosis",
            finished_at: "2026-12-29T00:28:00Z",
            biomarker_check: null,
            review_items: [
              {
                url: "https://www.medical-diagnosis.co.uk/exam/torch/",
                message:
                  "biomarker list differs from stored list (6 vs 8); not written",
              },
            ],
          },
        ],
      ),
      currentLists: new Map(),
    });
    show();
    const row = (await screen.findByText("Not compared yet")).closest("tr")!;
    expect(row).toHaveTextContent("Last sync 29 Dec 2026, 00:28");
    // Compared, match and differ are blank, never 0 and never a match.
    expect(within(row).getAllByText("–")).toHaveLength(3);
    expect(within(row).getByText("151")).toBeVisible();
    expect(screen.getByText("Not checked by its sync")).toBeVisible();
    expect(screen.getByText("None yet")).toBeVisible();
    expect(
      screen.getByText("The provider's page says: 6 biomarkers"),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Use the provider's list" }),
    ).toBeNull();
  });

  it("shows both lists and replaces ours only after a confirm", async () => {
    api.audit.mockResolvedValue({
      ...summariseComparison(
        ["medical-diagnosis"],
        [
          {
            id: RUN,
            provider_id: "medical-diagnosis",
            finished_at: "2026-12-29T00:28:00Z",
            biomarker_check: {
              part: 1,
              compared: 140,
              match: 139,
              differ: 1,
              unreadable: 2,
            },
            review_items: [
              {
                kind: "biomarkers",
                message: "List differs",
                test_id: TEST,
                test_name: "Kidney Profile",
                url: "https://www.medical-diagnosis.co.uk/exam/kidney/",
                stored: ["Creatinine", "Magnesium"],
                provider: ["Creatinine", "Urea"],
              },
            ],
          },
        ],
      ),
      currentLists: new Map([[TEST, ["Creatinine", "Magnesium"]]]),
    });
    api.apply.mockResolvedValue({ ok: true, message: "Done." });
    show();

    expect(await screen.findByText("140 of 163")).toBeVisible();
    // Some of these pages do give a list: the library does not know a name.
    expect(screen.getByText("Tests not compared (2)")).toBeVisible();
    expect(screen.getByText("Magnesium").tagName).toBe("STRONG");
    expect(screen.getByText("Urea").tagName).toBe("STRONG");
    fireEvent.click(
      screen.getByRole("button", { name: "Use the provider's list" }),
    );
    expect(api.apply).not.toHaveBeenCalled();
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      "New list: Creatinine, Urea.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Replace our list" }));
    await waitFor(() =>
      expect(api.apply).toHaveBeenCalledWith({
        data: { runId: RUN, testId: TEST },
      }),
    );
  });

  it("starts the provider's price sync only after a confirm that says prices change too", async () => {
    api.audit.mockResolvedValue({
      ...summariseComparison(["medical-diagnosis"], []),
      currentLists: new Map(),
    });
    api.request.mockResolvedValue({
      queued: [],
      skipped: [],
      feeds_refreshing: false,
    });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Check now" }));
    expect(api.request).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog", {
      name: "Check Medical Diagnosis now?",
    });
    expect(dialog).toHaveTextContent("also updates live prices");
    fireEvent.click(within(dialog).getByRole("button", { name: "Check now" }));
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith("medical-diagnosis"),
    );
  });

  it("shows the error, not empty figures, when the runs cannot be read", async () => {
    api.audit.mockRejectedValue(
      new Error("permission denied for table scrape_runs"),
    );
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "permission denied",
    );
    expect(screen.queryByText("None yet")).toBeNull();
  });

  it("keeps the figures, and says they are old, when a refresh fails", async () => {
    api.audit.mockResolvedValueOnce({
      ...summariseComparison(["medical-diagnosis"], []),
      currentLists: new Map(),
    });
    const { client } = renderControl(<AdminBiomarkerAuditPage />);
    expect(await screen.findByText("None yet")).toBeVisible();
    api.audit.mockRejectedValue(new Error("timeout"));
    await act(() =>
      client.invalidateQueries({ queryKey: ["control", "biomarker-audit"] }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /The refresh at .* failed, so these figures are from/,
    );
    expect(screen.getByText("None yet")).toBeVisible();
  });
});
