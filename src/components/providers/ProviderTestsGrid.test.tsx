import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/services/provider-grid-tests", () => ({
  getProviderGridTests: read,
}));
vi.mock("@/lib/viewPricing", () => ({
  loadViewPricing: async () => new Map(),
  mergeActiveRows: (rows: object[]) =>
    rows.map((row) => ({ ...row, collection_routes: [] })),
}));

import { TestProviders } from "@/test/test-providers";
import { ProviderTestsGrid } from "./ProviderTestsGrid";

afterEach(cleanup);
const show = () =>
  render(
    <ProviderTestsGrid
      providerSlug="medichecks"
      providerDisplayName="Medichecks"
    />,
    { wrapper: TestProviders },
  );

describe("the tests on a provider's page", () => {
  it("says a failed read failed, and shows the tests when it works", async () => {
    read
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue([
        { id: "a", test_name: "Ferritin Blood Test", price: 39 },
      ]);
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load these tests.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("article", { name: "Ferritin" }),
    ).toBeInTheDocument();
  });

  it("shows no section for a provider with no listed test", async () => {
    read.mockResolvedValue([]);
    const { container } = show();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("counts tests and add-ons apart, and does not call them all available", async () => {
    read.mockResolvedValue([
      { id: "a", test_name: "Ferritin Blood Test", price: 39 },
      { id: "b", test_name: "Iron", price: 9, is_addon: true },
      { id: "c", test_name: "Zinc", price: 9, is_addon: true },
    ]);
    show();
    expect(
      await screen.findByText("1 test and 2 add-ons listed"),
    ).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/tests available/);
  });
});
