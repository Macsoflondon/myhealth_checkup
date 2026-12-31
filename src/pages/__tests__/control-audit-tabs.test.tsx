/** Catalogue, logs, audit and alert tabs: full counts, and failed reads. */
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";
import { renderControl } from "@/test/render-control";

const db = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  invoke: vi.fn(),
  toastError: vi.fn(),
  importRows: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: db.from,
    rpc: db.rpc,
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
  },
}));
vi.mock("@/lib/edgeInvoke", () => ({ edgeInvoke: db.invoke }));
vi.mock("sonner", () => ({
  toast: { error: db.toastError, success: vi.fn(), info: vi.fn() },
}));
vi.mock(
  "@/lib/router-compat",
  async () => (await import("@/test/render-control")).routerStub,
);
vi.mock("@/components/admin/AdminRecoveryTokenPanel", () => ({
  AdminRecoveryTokenPanel: () => null,
}));
vi.mock("@/api/supabase/affiliate.api", () => ({
  fetchAffiliatePerformance: async () => ({
    totals: {
      clicks: 0,
      conversions: 0,
      conversion_rate: null,
      commission_gbp: 0,
      unmatched_conversions: 0,
      excluded_clicks: 0,
    },
    by_provider: [],
    by_placement: [],
  }),
  importAffiliateConversions: db.importRows,
}));

import { ScraperAlertsPanel } from "@/components/admin/ScraperAlertsPanel";
import LogsSection from "@/components/control/sections/LogsSection";
import NotificationsSection from "@/components/control/sections/NotificationsSection";
import { CategoryVerificationPanel } from "@/components/admin/CategoryVerificationPanel";
import AdminAffiliatePage from "../AdminAffiliatePage";
import AdminAuditConsolePage from "../AdminAuditConsolePage";
import AdminChangeLogPage from "../AdminChangeLogPage";
import AdminDataSharingPage from "../AdminDataSharingPage";
import AdminSecurityDiffPage from "../AdminSecurityDiffPage";
import AdminTestDashboardPage from "../AdminTestDashboardPage";

const timeout = { data: null, error: { message: "timeout" }, count: null };
const none = { data: [], error: null, count: 0 };
const stub = (answer: (table: string, calls: StubCall[]) => unknown) => {
  const q = queryStub(answer);
  db.from.mockImplementation(q.from);
  return q;
};
const has = (calls: StubCall[], method: string, ...args: unknown[]) =>
  calls.some(
    ([m, a]) => m === method && JSON.stringify(a) === JSON.stringify(args),
  );

beforeEach(() => {
  for (const fn of Object.values(db)) fn.mockReset();
});

describe("a failed read", () => {
  it.each([
    ["Test catalogue", <AdminTestDashboardPage />, /No test|no master tests/],
    ["System logs", <LogsSection />, /recorded nothing/],
    ["Audit console", <AdminAuditConsolePage />, /Nothing was recorded/],
    ["Change log", <AdminChangeLogPage />, /No admin action/],
    ["Data sharing", <AdminDataSharingPage />, /Nobody has shared/],
    ["Security diff", <AdminSecurityDiffPage />, /been reviewed|No scan has/],
    ["Alerts", <NotificationsSection />, /No alert is open/],
    ["Category check", <CategoryVerificationPanel />, /Every listed test/],
  ])("on %s shows as failed, never as empty", async (_, page, emptyText) => {
    stub(() => timeout);
    renderControl(page);
    expect((await screen.findAllByRole("alert"))[0]).toHaveTextContent(
      "timeout",
    );
    expect(screen.queryByText(emptyText)).toBeNull();
    expect(screen.queryByText("0")).toBeNull();
  });
});

describe("Test catalogue", () => {
  it("reads past 1,000 rows and counts only linked providers", async () => {
    stub((table, calls) => {
      const from = calls.find(([m]) => m === "range")?.[1][0] as number;
      if (table === "tests_master")
        return from === 0
          ? {
              data: [
                { id: "m1", test_name: "Iron", category: "general" },
                ...Array.from({ length: 999 }, (_, n) => ({
                  id: `x${n}`,
                  test_name: `Zed ${n}`,
                  category: "general",
                })),
              ],
              error: null,
            }
          : {
              data: [{ id: "m2", test_name: "Zinc", category: "vitamins" }],
              error: null,
            };
      if (table === "provider_tests")
        return {
          data: [
            {
              id: "l1",
              provider_id: "medichecks",
              test_name: "Iron Blood Test",
              price: 39,
            },
            {
              id: "l2",
              provider_id: "randox",
              test_name: "Ironman Check",
              price: 299,
            },
          ],
          error: null,
        };
      return {
        data: [
          {
            test_master_id: "m1",
            provider_id: "medichecks",
            provider_test_uuid: "l1",
          },
        ],
        error: null,
      };
    });
    renderControl(<AdminTestDashboardPage />);
    expect(await screen.findByText("1,001")).toBeInTheDocument();
    const iron = screen.getByText("Iron").closest("tr")!;
    expect(within(iron).getAllByText("£39.00")).toHaveLength(2);
    expect(within(iron).queryByText(/Randox/)).toBeNull();
    expect(
      screen.getByText(/1,000 master tests have no listed test linked/),
    ).toBeInTheDocument();
  });
});

describe("Test catalogue table", () => {
  const master = (id: string, test_name: string, biomarkers: unknown) => ({
    id,
    test_name,
    category: "general",
    sample_type: null,
    biomarkers,
  });
  const show = async () => {
    stub((table) => {
      if (table === "tests_master")
        return {
          data: [
            master("m1", "Iron", ["Iron", "Ferritin"]),
            master("m2", "Zinc", []),
          ],
          error: null,
        };
      if (table === "provider_tests")
        return {
          data: [
            { id: "l1", provider_id: "randox", test_name: "Iron", price: 0 },
          ],
          error: null,
        };
      return {
        data: [
          {
            test_master_id: "m1",
            provider_id: "randox",
            provider_test_uuid: "l1",
          },
        ],
        error: null,
      };
    });
    renderControl(<AdminTestDashboardPage />);
    return (await screen.findByText("Zinc")).closest("tr")!;
  };

  it("shows a dash, not 0, for a test whose biomarkers are not known", async () => {
    const zinc = await show();
    expect(within(zinc).getAllByRole("cell")[3]).toHaveTextContent(/^–$/);
    const iron = screen.getByText("Iron").closest("tr")!;
    expect(within(iron).getAllByRole("cell")[3]).toHaveTextContent(/^2$/);
  });

  it("sorts from the keyboard and says how it is sorted", async () => {
    await show();
    const header = screen.getByRole("columnheader", { name: "Test name" });
    expect(header).toHaveAttribute("aria-sort", "ascending");
    const button = within(header).getByRole("button", { name: "Test name" });
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(header).toHaveAttribute("aria-sort", "descending");
    expect(screen.getAllByRole("row")[1]).toHaveTextContent("Zinc");
    expect(
      screen.getByRole("columnheader", { name: "Category" }),
    ).toHaveAttribute("aria-sort", "none");
  });

  it("finds a provider by the name the page shows", async () => {
    await show();
    fireEvent.change(screen.getByPlaceholderText(/Search tests/), {
      target: { value: "Randox Health" },
    });
    expect(screen.queryByText("Zinc")).toBeNull();
    expect(screen.getByText("Iron")).toBeInTheDocument();
  });
});

describe("Audit console", () => {
  const row = (source: string, n: number) => ({
    source,
    id: `${source}-${n}`,
    event_time: "2026-12-29T12:00:00Z",
    actor_id: null,
    action: "allowed",
    target_table: "record-purge",
    target_id: null,
    ip_address: null,
    severity: "C1",
    payload: {},
  });

  it("says when a source holds more than was read", async () => {
    stub((_, calls) =>
      has(calls, "eq", "source", "protected_call_log")
        ? { data: [row("protected_call_log", 1)], error: null, count: 2083 }
        : none,
    );
    renderControl(<AdminAuditConsolePage />);
    expect(
      await screen.findByText("Protected calls: 2,083"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/newest 500 rows are read for protected calls/),
    ).toBeInTheDocument();
  });

  it("warns when a download could not be logged", async () => {
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    stub((table) =>
      table === "admin_activity_log"
        ? { error: { message: "refused" } }
        : { data: [row("audit_logs", 1)], error: null, count: 1 },
    );
    renderControl(<AdminAuditConsolePage />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Download 5 rows" }),
    );
    await waitFor(() =>
      expect(db.toastError).toHaveBeenCalledWith(
        expect.stringContaining("the change log did not record it"),
        { description: "refused" },
      ),
    );
  });
});

describe("Data sharing", () => {
  it("keeps every count while one status is shown", async () => {
    const grant = (id: string, status: string) => ({
      id,
      user_id: "0123456789",
      recipient_email: "gp@example.com",
      recipient_org: null,
      purpose: "Review",
      status,
      granted_at: "2026-12-01T00:00:00Z",
      expires_at: "2026-12-08T00:00:00Z",
      last_accessed_at: null,
      access_count: 0,
      revoked_reason: null,
    });
    stub(() => ({
      data: [grant("1", "active"), grant("2", "revoked")],
      error: null,
      count: 2,
    }));
    renderControl(<AdminDataSharingPage />);
    fireEvent.click(await screen.findByRole("button", { name: "active (1)" }));
    expect(
      screen.getByRole("button", { name: "revoked (1)" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("gp@example.com")).toHaveLength(1);
  });
});

describe("Security diff", () => {
  const scan = (id: string, scanned_at: string, has_diff: boolean) => ({
    id,
    scanned_at,
    total_findings: 6,
    error_count: 0,
    warn_count: 6,
    findings: [],
    added_findings: [],
    removed_findings: [],
    modified_findings: [],
    has_diff,
    acknowledged_at: null,
  });

  it("lists a change that is older than the newest scans, and marks it reviewed", async () => {
    const q = stub((_, calls) =>
      has(calls, "eq", "has_diff", true)
        ? {
            data: [scan("old", "2026-10-01T09:00:00Z", true)],
            error: null,
            count: 18,
          }
        : calls.some(([m]) => m === "update")
          ? { data: [{ id: "old" }], error: null }
          : { data: [scan("new", "2026-12-29T13:00:00Z", false)], error: null },
    );
    renderControl(<AdminSecurityDiffPage />);
    expect(
      await screen.findByText("18 changes to review, newest first"),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark as reviewed" }));
    });
    expect(q.callsOn("security_scan_snapshots")).toContainEqual([
      "update",
      [expect.objectContaining({ acknowledged_by: "me" })],
    ]);
    expect(db.toastError).not.toHaveBeenCalled();
  });
});

describe("Alerts", () => {
  const alert = {
    id: "a1",
    provider_id: "lola-health",
    alert_type: "below_floor",
    severity: "critical",
    message: "Lola Health fell to 12 tests",
    current_count: 12,
    previous_count: 95,
    expected_min: 60,
    acknowledged: false,
    created_at: "2026-12-29T03:00:00Z",
  };
  const answers =
    (update: unknown) =>
    (_: string, calls: StubCall[]): unknown =>
      calls.some(([m]) => m === "update")
        ? update
        : calls.some(([m]) => m === "in")
          ? { data: null, error: null, count: 40 }
          : has(calls, "eq", "acknowledged", false)
            ? { data: [alert], error: null, count: 312 }
            : none;

  it("counts every open alert, not the ones listed", async () => {
    stub(answers(none));
    renderControl(<NotificationsSection />);
    expect(await screen.findByText("312")).toBeInTheDocument();
    expect(screen.getByText("40")).toBeInTheDocument();
    expect(
      screen.getByText(/The newest 1 of 312 are listed/),
    ).toBeInTheDocument();
  });

  // Acknowledging goes through admin_acknowledge_alert() since 31/12/2026.
  // It refuses with a reason, where the table update it replaced answered a
  // refusal with no rows and no error.
  it("says so when the database refuses an acknowledgement", async () => {
    stub(answers(none));
    db.rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "Two-step sign-in required" },
    });
    renderControl(<NotificationsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Acknowledge" }));
    // The first press asks. The second, in the dialog, writes.
    expect(db.toastError).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Acknowledge",
      }),
    );
    await waitFor(() =>
      expect(db.toastError).toHaveBeenCalledWith(
        "The alert was not acknowledged",
        {
          description:
            "The database refused this change. Sign in again with your two-step code.",
        },
      ),
    );
    expect(db.rpc).toHaveBeenCalledWith("admin_acknowledge_alert", {
      p_id: "a1",
      p_on: true,
    });
  });

  it("checks test counts only after a confirm, and shows a failure", async () => {
    stub(answers(none));
    db.invoke.mockRejectedValue(new Error("scraper-health-check [500]: no"));
    renderControl(<ScraperAlertsPanel />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Check test counts" }),
    );
    expect(db.invoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Check counts" }));
    expect(
      await screen.findByText(/The check did not finish\. no$/),
    ).toBeInTheDocument();
  });
});

describe("Affiliate imports", () => {
  it("writes nothing until the import is confirmed", async () => {
    db.importRows.mockResolvedValue({ imported: 1, matched: 0, unmatched: 1 });
    renderControl(<AdminAffiliatePage />);
    const csv =
      "provider_id,network_reference,status,commission_gbp,converted_at\nmedichecks,R1,confirmed,5.00,2026-12-01T10:00:00Z\n";
    const file = new File([csv], "report.csv", { type: "text/csv" });
    file.text = async () => csv;
    fireEvent.change(await screen.findByLabelText("CSV file"), {
      target: { files: [file] },
    });
    expect(await screen.findByText(/1 row ready/)).toBeInTheDocument();
    expect(db.importRows).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Import rows" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Import rows",
      }),
    );
    expect(await screen.findByText(/Imported 1 rows/)).toBeInTheDocument();
  });
});
