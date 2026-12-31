/** Crawls, Providers and Audits: the live tables, and honest button results. */
import { QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";
import { renderControl } from "@/test/render-control";

const db = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  invoke: vi.fn(),
  promote: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: db.rpc, from: db.from },
}));
vi.mock("@/lib/edgeInvoke", async (original) => ({
  ...(await original<typeof import("@/lib/edgeInvoke")>()),
  edgeInvoke: db.invoke,
}));
vi.mock("@/lib/admin/promotion.functions", () => ({
  runPromotion: db.promote,
}));
vi.mock("@/components/admin/NormalizeCategoriesCard", () => ({
  NormalizeCategoriesCard: () => null,
}));
vi.mock(
  "@/lib/router-compat",
  async () => (await import("@/test/render-control")).routerStub,
);

import { EdgeFunctionError } from "@/lib/edgeInvoke";
import AuditsSection from "./AuditsSection";
import CrawlsSection from "./CrawlsSection";
import ProvidersSection from "./ProvidersSection";

const now = () => new Date().toISOString();
const hoursAgo = (h: number) =>
  new Date(Date.now() - h * 3_600_000).toISOString();
const timeout = { data: null, error: { message: "timeout" }, count: null };
const none = { data: [], error: null, count: 0 };

const syncRow = (
  provider_id: string,
  over: object = {},
  cycle: object = {},
) => ({
  provider_id,
  active_tests: 44,
  last_cycle: {
    status: "success",
    started_at: hoursAgo(1),
    finished_at: hoursAgo(1),
    tests_seen: 44,
    tests_updated: 30,
    tests_new: 1,
    tests_deactivated: 2,
    errors: 0,
    runs: 1,
    ...cycle,
  },
  next_scheduled_at: null,
  queued_jobs: 0,
  next_job_at: null,
  last_requested_at: null,
  last_request_failed_jobs: 0,
  last_request_failure: null,
  ...over,
});
const linkRow = (status: string, started_at: string, details: unknown) => ({
  id: `${status}-${started_at}`,
  status,
  started_at,
  completed_at: null,
  details,
});
const done = linkRow("partial", hoursAgo(8), {
  total: 739,
  ok: 644,
  broken: 0,
  summary: { "lola-health": { total: 95, ok: 0, broken: 0 } },
});

let linkRows: unknown[];
let tables: Record<string, unknown>;
let rpcs: Record<string, unknown>;
const trigger = (calls: StubCall[]) =>
  calls.find(([m, a]) => m === "eq" && a[0] === "trigger_source")?.[1][1];

beforeEach(() => {
  for (const fn of Object.values(db)) fn.mockReset();
  linkRows = [done];
  tables = {};
  rpcs = {
    admin_price_sync_status: {
      data: [syncRow("randox"), syncRow("clinilabs")],
      error: null,
    },
    admin_platform_health: {
      data: {
        price_syncs: {
          runs: 60,
          failed: 1,
          partial: 2,
          last_started_at: hoursAgo(1),
        },
        checks: [],
      },
      error: null,
    },
  };
  db.rpc.mockImplementation((name: string) =>
    Promise.resolve(rpcs[name] ?? timeout),
  );
  db.from.mockImplementation(
    queryStub((table, calls) =>
      table === "scrape_run_log"
        ? trigger(calls) === "url-verification"
          ? { data: linkRows, error: null }
          : (tables["promotions"] ?? none)
        : (tables[table] ?? none),
    ).from,
  );
});

const press = async (name: string) => {
  fireEvent.click(await screen.findByRole("button", { name }));
};
const confirm = (name: string) =>
  fireEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", { name }),
  );
const panel = (title: string) =>
  within(screen.getByRole("heading", { name: title }).closest("section")!);

describe("Crawls tab", () => {
  it("shows the link checks as link checks and the promotion runs apart", async () => {
    tables["promotions"] = {
      data: [
        linkRow("partial", hoursAgo(2), {
          processed: 764,
          mappings_upserted: 762,
          skipped: 2,
          skipped_reasons: { "It has no category page yet.": 2 },
        }),
      ],
      error: null,
    };
    renderControl(<CrawlsSection />);
    expect(await screen.findByText("644 of 739")).toBeInTheDocument();
    expect(
      await screen.findByText(/Not checked: Lola Health \(95 of 95\)/),
    ).toBeInTheDocument();
    expect(
      await panel("Promotion runs").findByText(
        /764 listings read, 762 mappings written.*2 left out: it has no category page yet \(2\)/,
      ),
    ).toBeInTheDocument();
    expect(await screen.findByText("1 failed, 2 partial")).toBeInTheDocument();
  });

  it("says no promotion run is recorded, not that it ran with zeros", async () => {
    renderControl(<CrawlsSection />);
    expect(
      await screen.findByText(/No run is recorded yet/),
    ).toBeInTheDocument();
  });

  it("gives the real reason a promotion run did not start", async () => {
    db.promote.mockRejectedValueOnce(new Error("Failed to fetch"));
    renderControl(<CrawlsSection />);
    await press("Link tests now");
    confirm("Link tests");
    expect(
      await screen.findByText(/The server could not be reached/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/two-step code/)).toBeNull();

    db.promote.mockRejectedValueOnce(new Error("Unauthorized"));
    await press("Link tests now");
    confirm("Link tests");
    expect(await screen.findByText(/two-step code/)).toBeInTheDocument();
  });

  it("asks first, then shows the check as running, not as failed or done", async () => {
    db.invoke.mockImplementation(async () => {
      linkRows = [linkRow("running", now(), { scope: "all" }), done];
      return { started: true, already_running: false, run_id: "r" };
    });
    renderControl(<CrawlsSection />);
    await press("Check links now");
    expect(db.invoke).not.toHaveBeenCalled();
    confirm("Check links");
    expect(
      await screen.findByRole("button", { name: "Checking links" }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/The check is running/)).toBeInTheDocument();
    // The figures stay those of the last check that has any.
    expect(screen.getByText("644 of 739")).toBeInTheDocument();
  });

  it("shows why a check did not start", async () => {
    db.invoke.mockRejectedValue(new Error("scrape-and-verify [503]: busy"));
    renderControl(<CrawlsSection />);
    await press("Check links now");
    confirm("Check links");
    expect(
      await screen.findByText(/The check did not start\. .*busy/),
    ).toBeInTheDocument();
  });

  it("shows a failed read on its own panel, with no zeros", async () => {
    rpcs["admin_platform_health"] = timeout;
    tables["scrape_runs"] = timeout;
    renderControl(<CrawlsSection />);
    expect(
      await screen.findByText(/price sync totals could not be loaded/),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/price sync runs could not be loaded/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Price sync runs, 24 hours")).toBeNull();
    expect(screen.queryByText(/No price sync has run/)).toBeNull();
  });

  it("leaves the weekly ratings refresh out of the price sync runs", async () => {
    const q = queryStub(() => none);
    db.from.mockImplementation(q.from);
    renderControl(<CrawlsSection />);
    await waitFor(() =>
      expect(q.callsOn("scrape_runs")).toContainEqual([
        "like",
        ["scraper_function", "mhc-%"],
      ]),
    );
  });
});

describe("Providers tab", () => {
  it("counts a stale or failed sync as one to look at", async () => {
    rpcs["admin_price_sync_status"] = {
      data: [
        syncRow("randox"),
        syncRow("clinilabs", {}, { status: "error" }),
        syncRow("medichecks", {}, { finished_at: hoursAgo(20) }),
        syncRow("lola-health", {}, { status: "partial" }),
        syncRow("tuli-health", { active_tests: 0, last_cycle: null }),
      ],
      error: null,
    };
    renderControl(<ProvidersSection />);
    expect(await screen.findByText("Out of date")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("Partly synced")).toBeInTheDocument();
    expect(screen.getByText("No tests listed")).toBeInTheDocument();
    expect(
      screen.getByText("Clinilabs, Medichecks, Lola Health"),
    ).toBeInTheDocument();
    expect(screen.getByText("176")).toBeInTheDocument();
  });

  it("shows prices changed, not the rows each sync wrote", async () => {
    rpcs["admin_price_sync_status"] = {
      data: [
        syncRow("randox", {}, { prices_changed: 3 }),
        syncRow("clinilabs"),
      ],
      error: null,
    };
    renderControl(<ProvidersSection />);
    expect(await screen.findByText("3, 1, 2")).toBeInTheDocument();
    // The database did not count them for this one: a dash, never the rows written.
    expect(screen.getByText("–, 1, 2")).toBeInTheDocument();
  });

  it("lists price changes, and pages a sync could not read with the reason", async () => {
    tables["provider_price_changes"] = {
      data: [
        {
          id: 1,
          provider_test_id: "t",
          provider_id: "medichecks",
          test_name: "Iron",
          old_price: 45,
          new_price: 39,
          changed_at: hoursAgo(5),
        },
      ],
      error: null,
      count: 1,
    };
    tables["scrape_runs"] = {
      data: [
        {
          id: "r",
          provider_id: "randox",
          status: "partial",
          started_at: hoursAgo(1),
          finished_at: hoursAgo(1),
          part: 1,
          pages_read: 53,
          pages_gone: 0,
          pages_unread: 1,
          problem_count: 1,
          errors: [
            {
              message: "the page answered HTTP 503",
              url: "https://example.com/x",
              test: "Everyman",
            },
          ],
        },
      ],
      error: null,
    };
    renderControl(<ProvidersSection />);
    expect(await screen.findByText("−£6.00")).toBeInTheDocument();
    // An older row's new price is not today's price, so it is not headed "Now".
    expect(
      screen.getByRole("columnheader", { name: "To" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Now" })).toBeNull();
    expect(
      await screen.findByRole("link", { name: "Everyman" }),
    ).toHaveAttribute("href", "https://example.com/x");
    expect(screen.getByText("the page answered HTTP 503")).toBeInTheDocument();
  });

  it("says price history is not available yet before its migration", async () => {
    tables["provider_price_changes"] = {
      data: null,
      error: { message: "not found", code: "PGRST205" },
      count: null,
    };
    renderControl(<ProvidersSection />);
    expect(await screen.findByText(/Not available yet/)).toBeInTheDocument();
    expect(await screen.findByText("88")).toBeInTheDocument();
  });

  it("shows no totals when the provider status cannot be read", async () => {
    rpcs["admin_price_sync_status"] = timeout;
    renderControl(<ProvidersSection />);
    expect(
      await screen.findByText(/The providers could not be loaded/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Listed tests")).toBeNull();
  });
});

describe("Audits tab", () => {
  it("shows each button's real result", async () => {
    db.invoke.mockImplementation(async (name: string) => {
      if (name === "verify-provider-images")
        return { ok: true, checked: 3, counts: { ok: 2, missing: 1 } };
      throw new Error("Google did not take the sitemap (HTTP 403).");
    });
    renderControl(<AuditsSection />);
    await press("Check pictures");
    expect(db.invoke).not.toHaveBeenCalled();
    confirm("Check pictures");
    expect(
      await screen.findByText(
        /3 pictures checked: 2 fine, 1 with no picture stored/,
      ),
    ).toBeInTheDocument();
    await press("Send sitemap");
    confirm("Send sitemap");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Failed at .* Google did not take the sitemap \(HTTP 403\)/,
    );
  });

  it("reads the count out of an IndexNow refusal", async () => {
    db.invoke.mockRejectedValue(
      new EdgeFunctionError("indexnow-submit [429]: {}", 429, {
        submitted: 0,
        total: 1012,
        batches: [{ status: 429 }],
      }),
    );
    renderControl(<AuditsSection />);
    await press("Send addresses");
    confirm("Send addresses");
    expect(
      await screen.findByText(/IndexNow took 0 of 1,012 addresses/),
    ).toBeInTheDocument();
  });

  it("shows when the addresses last went out, before and on the press", async () => {
    tables["admin_activity_log"] = {
      data: {
        created_at: "2026-12-30T09:05:00Z",
        new_value: { submitted: 1012, total: 1012 },
      },
      error: null,
    };
    renderControl(<AuditsSection />);
    const last = /Last sent 30 Dec 2026, 09:05: 1,012 of 1,012 addresses taken/;
    expect(await screen.findByText(last)).toBeInTheDocument();
    await press("Send addresses");
    expect(
      within(await screen.findByRole("alertdialog")).getByText(last),
    ).toBeInTheDocument();
  });

  it("keeps a run and its result for an admin who leaves and comes back", async () => {
    let answer: (value: unknown) => void = () => {};
    db.invoke.mockImplementation(
      () => new Promise((resolve) => (answer = resolve)),
    );
    const { client, unmount } = renderControl(<AuditsSection />);
    const again = () =>
      render(
        <QueryClientProvider client={client}>
          <AuditsSection />
        </QueryClientProvider>,
      );
    await press("Check pictures");
    confirm("Check pictures");
    expect(await screen.findByText(/Running since/)).toBeInTheDocument();
    expect(db.invoke).toHaveBeenCalledWith(
      "verify-provider-images",
      undefined,
      {
        timeoutMs: 150_000,
      },
    );
    unmount();
    const second = again();
    // Still running, so it cannot be started a second time.
    expect(await screen.findByText(/Running since/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Check pictures" }),
    ).toHaveAttribute("aria-disabled", "true");
    second.unmount();
    answer({ ok: true, checked: 1, counts: { ok: 1 } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    again();
    expect(
      await screen.findByText(/1 pictures checked: 1 fine/),
    ).toBeInTheDocument();
    expect(db.invoke).toHaveBeenCalledTimes(1);
  });

  it("tells a missing stored picture from a card with no picture", async () => {
    tables["provider_image_audit"] = {
      data: { run_id: "r", checked_at: "2026-12-28T03:15:00Z" },
      error: null,
    };
    const problems = [
      {
        id: "1",
        provider_id: "sports-blood-tests",
        test_name: "Performance",
        image_url: null,
        status: "missing",
        issue: null,
      },
      {
        id: "2",
        provider_id: "london-medical-laboratory",
        test_name: "An unknown kit",
        image_url: "https://elsewhere.example/kit.png",
        status: "wrong_host",
        issue: null,
      },
    ];
    db.from.mockImplementation(
      queryStub((table, calls) =>
        table === "provider_image_audit_latest"
          ? {
              data: [
                { provider_id: "sports-blood-tests", total: 12, ok: 11 },
                { provider_id: "london-medical-laboratory", total: 34, ok: 33 },
              ],
              error: null,
            }
          : table === "provider_image_audit"
            ? calls.some(([m]) => m === "maybeSingle")
              ? tables["provider_image_audit"]
              : { data: problems, error: null }
            : none,
      ).from,
    );
    renderControl(<AuditsSection />);
    expect(
      await screen.findByText(/44 of 46 stored pictures are fine/),
    ).toHaveTextContent(
      "1 of the rest show the site's own kit picture, so 1 test needs a look",
    );
    expect(screen.getByText("On another site's address")).toBeInTheDocument();
  });

  it("shows no figure and no good news when every read fails", async () => {
    db.from.mockImplementation(queryStub(() => timeout).from);
    db.rpc.mockResolvedValue(timeout);
    renderControl(<AuditsSection />);
    expect(await screen.findAllByText("Could not be read")).toHaveLength(4);
    expect(screen.queryByText("0")).toBeNull();
  });
});
