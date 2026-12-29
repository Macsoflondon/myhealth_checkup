import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UploadPlanRow } from "@/lib/admin/test-upload-plan";

const fns = vi.hoisted(() => ({ plan: vi.fn(), add: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/admin/test-upload.functions", () => ({
  getTestUploadPlan: fns.plan,
  addBundledTests: fns.add,
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

import AdminTestUploadPage from "../AdminTestUploadPage";

const row = (extra: Partial<UploadPlanRow>): UploadPlanRow => ({
  id: "a",
  providerId: "medichecks",
  name: "Iron Blood Test",
  price: 49,
  url: "https://www.medichecks.com/products/iron",
  category: "General Health",
  state: "new",
  reason: "Not listed yet.",
  livePrice: null,
  ...extra,
});

const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AdminTestUploadPage />
    </QueryClientProvider>,
  );

beforeEach(() => {
  fns.plan.mockReset();
  fns.add.mockReset();
});

describe("Test upload tab", () => {
  it("writes nothing until a test is ticked and the confirm is accepted", async () => {
    fns.plan.mockResolvedValue([
      row({}),
      row({ id: "b", name: "Liver Function Blood Test" }),
    ]);
    fns.add.mockResolvedValue([
      { id: "a", name: "Iron Blood Test", ok: true, message: "Added." },
    ]);
    show();

    const button = await screen.findByRole("button", {
      name: "Tick tests to add",
    });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Iron Blood Test" }));
    fireEvent.click(screen.getByRole("button", { name: "Add 1 test" }));
    expect(fns.add).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("alertdialog", {
        name: "Add 1 test to the live catalogue?",
      }),
    ).toHaveTextContent("Iron Blood Test, Medichecks, £49.00");

    fireEvent.click(screen.getByRole("button", { name: "Add 1 test" }));
    await waitFor(() =>
      expect(fns.add).toHaveBeenCalledWith({ data: { ids: ["a"] } }),
    );
    expect(await screen.findByText("1 test added, 0 not added.")).toBeVisible();
  });

  it("shows both prices of a listed test and offers no action on it", async () => {
    fns.plan.mockResolvedValue([
      row({
        state: "listed",
        price: 29,
        livePrice: 19,
        reason: "Already listed.",
      }),
      row({ id: "b", state: "refused", reason: "The link opens a homepage." }),
    ]);
    show();
    expect(
      await screen.findByText(
        "Nothing to add. 1 test already listed, 1 refused.",
      ),
    ).toBeVisible();
    expect(screen.getByText("£29.00")).toBeVisible();
    expect(screen.getByText("£19.00")).toBeVisible();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows an error instead of an empty list when the check fails", async () => {
    fns.plan.mockRejectedValue(new Error("The catalogue could not be checked"));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "could not be checked",
    );
  });
});
