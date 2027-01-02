import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Signed-in accounts may not insert into uploaded_test_results or
 * biomarker_readings (SELECT has_table_privilege, 31/12/2026: false for both).
 * The planned health record writes through record_* functions, so the old
 * upload screen stays out of reach until then.
 */
const { upload, remove, insert } = vi.hoisted(() => ({
  upload: vi.fn(async () => ({ error: null })),
  remove: vi.fn(async () => ({ error: null })),
  insert: vi.fn(),
}));
vi.mock("@/hooks/queries/useSoldOutTests", () => ({
  useSoldOutTests: () => ({ isSoldOut: () => false }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: async () => ({
        data: { user: { id: "22222222-2222-4222-8222-222222222222" } },
      }),
    },
    storage: { from: () => ({ upload, remove }) },
  },
}));
vi.mock("@/api/supabase/healthData.api", () => ({
  healthDataApi: { uploadTestResult: insert },
}));
vi.mock("@/hooks/queries/useDashboardData", () => ({
  useDashboardData: () => ({
    favorites: [],
    orders: [],
    savedProviders: [],
    isLoading: false,
  }),
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams("tab=upload"), vi.fn()],
}));
vi.mock("../StageOneHealthRecords", () => ({
  StageOneHealthRecords: () => <p>overview</p>,
}));
vi.mock("../ProfileSettings", () => ({ default: () => null }));

import { HealthDataHub } from "../HealthDataHub";
import { TestResultUploader } from "../TestResultUploader";

describe("the old result upload", () => {
  beforeEach(() => vi.clearAllMocks());

  it("cannot be opened, not even by its address", () => {
    render(<HealthDataHub />);
    expect(screen.getByText("overview")).toBeInTheDocument();
    expect(screen.queryByText(/Upload/i)).not.toBeInTheDocument();
  });

  it("leaves no file behind when its row is refused", async () => {
    insert.mockResolvedValue({ error: new Error("permission denied") });
    const { container } = render(<TestResultUploader />);
    fireEvent.change(screen.getByLabelText("Test Name *"), {
      target: { value: "Blood count" },
    });
    fireEvent.change(screen.getByLabelText("Test Date *"), {
      target: { value: "2026-12-01" },
    });
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: {
        files: [
          new File(["%PDF-1.4"], "result.pdf", { type: "application/pdf" }),
        ],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Upload test result" }));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
    expect(remove.mock.calls[0]).toEqual([
      [(upload.mock.calls[0] as unknown[])[0]],
    ]);
  });
});
