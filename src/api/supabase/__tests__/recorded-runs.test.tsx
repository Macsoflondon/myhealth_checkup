/** Work an admin starts by hand leaves a row that says who and how it ended. */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";
import { renderControl } from "@/test/render-control";

const db = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  invoke: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: db.from,
    rpc: db.rpc,
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
  },
}));
vi.mock("@/lib/edgeInvoke", () => ({ edgeInvoke: db.invoke }));

import { recorded } from "@/api/supabase/auditTrail.api";
import { AdminRecoveryTokenPanel } from "@/components/admin/AdminRecoveryTokenPanel";
import { PriceSyncPanel } from "@/components/control/PriceSyncPanel";

let q: ReturnType<typeof queryStub>;
const rows = () =>
  q
    .callsOn("admin_activity_log")
    .filter(([method]) => method === "insert")
    .map(([, [row]]) => row);

beforeEach(() => {
  q = queryStub(() => ({ data: null, error: null }));
  db.from.mockReset().mockImplementation(q.from);
  db.rpc.mockReset();
  db.invoke.mockReset();
});

describe("recorded", () => {
  it("logs a failure in words and passes it on", async () => {
    const failure = new Error("scrape-and-verify [503]: The check is busy.");
    await expect(
      recorded("link_check_started", "Every listed test", () =>
        Promise.reject(failure),
      ),
    ).rejects.toBe(failure);
    expect(rows()).toEqual([
      expect.objectContaining({
        admin_user_id: "me",
        action: "link_check_started",
        success: false,
        error_message: "The check is busy.",
      }),
    ]);
  });

  it("gives the answer when the row cannot be written", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    db.from.mockImplementation(() => {
      throw new Error("down");
    });
    await expect(
      recorded("sitemap_sent", "Google", () => Promise.resolve(7)),
    ).resolves.toBe(7);
    expect(quiet).toHaveBeenCalled();
    quiet.mockRestore();
  });
});

it("a price sync started by hand is in the change log", async () => {
  db.rpc.mockImplementation((name: string) =>
    Promise.resolve({
      data:
        name === "admin_price_sync_status"
          ? [
              {
                provider_id: "lola-health",
                active_tests: 37,
                last_cycle: null,
                queued_jobs: 0,
              },
            ]
          : { queued: [], skipped: [], feeds_refreshing: false },
      error: null,
    }),
  );
  renderControl(<PriceSyncPanel />);
  fireEvent.click(await screen.findByRole("button", { name: "Sync now" }));
  expect(rows()).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
  await waitFor(() =>
    expect(rows()).toEqual([
      expect.objectContaining({
        action: "price_sync_requested",
        resource_type: "price_sync",
        resource_name: "Lola Health",
        success: true,
      }),
    ]),
  );
});

it("a recovery token leaves a row without the address", async () => {
  db.invoke.mockResolvedValue({ success: true, expiresInMinutes: 15 });
  renderControl(<AdminRecoveryTokenPanel />);
  fireEvent.change(screen.getByLabelText("Administrator email"), {
    target: { value: "second@example.test" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Email token" }));
  fireEvent.click(screen.getByRole("button", { name: "Email token" }));
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(rows()[0]).toMatchObject({
    action: "recovery_token_sent",
    resource_type: "admin_account",
    success: true,
  });
  expect(JSON.stringify(rows())).not.toContain("example.test");
});
