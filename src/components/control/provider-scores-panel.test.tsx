import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderScoresPanel } from "./provider-scores-panel";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

const row = {
  provider_id: "lola-health",
  source: "trustpilot",
  rating: 4.5,
  listing_url: "https://uk.trustpilot.com/review/lolahealth.co",
  checked_at: "2027-01-02T12:54:34Z",
  last_attempt_at: "2027-01-02T12:54:33Z",
  last_status: "ok",
  last_error: null,
  hidden_at: null,
  hidden_reason: null,
};
const unlinked = {
  ...row,
  provider_id: "medichecks",
  source: null,
  rating: null,
  listing_url: null,
  last_status: "no_listing_link",
  last_error: "the link beside the score goes to www.medichecks.com",
};
const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ProviderScoresPanel />
    </QueryClientProvider>,
  );

describe("ProviderScoresPanel", () => {
  beforeEach(() => rpc.mockReset());

  it("removes one score only after a reason and a second press", async () => {
    rpc.mockImplementation(async (name: string) =>
      name === "admin_provider_scores"
        ? { data: [row, unlinked], error: null }
        : { data: null, error: null },
    );
    show();
    // A provider with no score says why and offers nothing to remove.
    expect(await screen.findByText(unlinked.last_error)).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /^Remove Lola/ }));
    const act = screen.getByRole("button", { name: "Remove score" });
    expect(act).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByLabelText(/Why are you removing/), {
      target: { value: "A reader reported a wrong score." },
    });
    fireEvent.click(act);
    expect(rpc).not.toHaveBeenCalledWith(
      "admin_set_provider_score_hidden",
      expect.anything(),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Remove score" }),
    );
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith("admin_set_provider_score_hidden", {
        p_provider_id: "lola-health",
        p_hidden: true,
        p_reason: "A reader reported a wrong score.",
      }),
    );
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      expect.stringContaining("the score is off the site"),
    );
  });

  it("says so when the database change is not applied yet", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function" },
    });
    show();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Not available yet",
    );
  });
});
