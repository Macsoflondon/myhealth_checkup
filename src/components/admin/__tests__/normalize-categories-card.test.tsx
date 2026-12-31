import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const edgeInvoke = vi.hoisted(() => vi.fn());
const table = vi.hoisted(() => ({
  answer: { data: [] as unknown[] | null, error: null as unknown, count: 0 },
}));
vi.mock("@/lib/edgeInvoke", () => ({ edgeInvoke }));
vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/query-stub")).queryStub(() => table.answer),
}));

import type { CategoryReviewTest } from "@/api/supabase/categoryRules.api";
import { changeFor, describeReview } from "@/lib/admin/category-review";
import { NormalizeCategoriesCard } from "../NormalizeCategoriesCard";
import { SectionMappingAuditPanel } from "../SectionMappingAuditPanel";

const pages = [
  { slug: "diabetes", label: "Diabetes", page_path: "/tests/diabetes" },
  { slug: "general-health", label: "General Health", page_path: "/wellness" },
];
const test = (over: Partial<CategoryReviewTest> = {}): CategoryReviewTest => ({
  id: "a",
  provider_id: "medichecks",
  test_name: "New HbA1c Test",
  url: "https://www.medichecks.com/products/new",
  source_section: null,
  created_at: "2026-12-29T09:00:00Z",
  current: "general-health",
  proposed: "general-health",
  decided_by: "none",
  reason: "No rule matches: nobody has placed this test yet",
  ...over,
});
const review = (tests: CategoryReviewTest[], over = {}) => ({
  checked: 764,
  open: tests.length,
  matching: tests.length,
  pages,
  tests,
  sections_without_rule: [],
  ...over,
});
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NormalizeCategoriesCard />
    </QueryClientProvider>,
  );
const applied = () =>
  edgeInvoke.mock.calls.filter(([, body]) => body.action === "apply");

beforeEach(() => {
  edgeInvoke.mockReset();
  table.answer = { data: [], error: null, count: 0 };
});

describe("category normaliser", () => {
  it("shows what needs a look as soon as it opens, and changes nothing", async () => {
    edgeInvoke.mockResolvedValue(review([test()]));
    show();
    expect(await screen.findByText("New HbA1c Test")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe(
      "1 of 764 tests needs a look.",
    );
    // dryRun keeps the function's older version from changing anything.
    expect(edgeInvoke).toHaveBeenCalledWith("normalize-test-categories", {
      action: "preview",
      search: null,
      dryRun: true,
    });
    const button = screen.getByRole("button", { name: /Confirm ticked tests/ });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(applied()).toEqual([]);
  });

  it("sends only the ticked tests, and only after the second confirmation", async () => {
    edgeInvoke
      .mockResolvedValueOnce(
        review([test(), test({ id: "b", test_name: "Other Test" })]),
      )
      .mockResolvedValueOnce({ confirmed: 1, refused: 0, results: [] })
      .mockResolvedValue(review([]));
    show();
    await screen.findByText("New HbA1c Test");
    fireEvent.change(
      screen.getByRole("combobox", { name: "Page for New HbA1c Test" }),
      { target: { value: "diabetes" } },
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Confirm New HbA1c Test" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm ticked tests (1)" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain(
      "New HbA1c Test (Medichecks): General Health → Diabetes",
    );
    expect(dialog.textContent).not.toContain("Other Test");
    expect(applied()).toEqual([]);

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirm 1 test" }),
    );
    await waitFor(() => expect(applied()).toHaveLength(1));
    expect(applied()[0]).toEqual([
      "normalize-test-categories",
      {
        action: "apply",
        confirm: true,
        changes: [{ id: "a", from: "general-health", to: "diabetes" }],
      },
    ]);
    expect(await screen.findByText("1 test confirmed.")).toBeTruthy();
    expect(
      await screen.findByText("All 764 tests are on a confirmed page."),
    ).toBeTruthy();
  });

  it("cancelling changes nothing", async () => {
    edgeInvoke.mockResolvedValue(review([test()]));
    show();
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Confirm New HbA1c Test" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm ticked tests (1)" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(applied()).toEqual([]);
  });

  it("says which tests were not changed and why", async () => {
    edgeInvoke
      .mockResolvedValueOnce(review([test()]))
      .mockResolvedValueOnce({
        confirmed: 0,
        refused: 1,
        results: [
          {
            id: "a",
            test_name: "New HbA1c Test",
            to: "general-health",
            ok: false,
            problem:
              "Its page changed after you opened this list. Check again.",
          },
        ],
      })
      .mockResolvedValue(review([test()]));
    show();
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Confirm New HbA1c Test" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm ticked tests (1)" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Confirm 1 test" }),
    );
    expect(
      await screen.findByText(/Its page changed after you opened this list/),
    ).toBeTruthy();
  });

  it("shows a refusal, and an answer from the older function, as an error", async () => {
    edgeInvoke.mockRejectedValueOnce(new Error("Two-step sign-in required"));
    const first = show();
    expect(await screen.findByText("Two-step sign-in required")).toBeTruthy();
    first.unmount();
    edgeInvoke.mockResolvedValueOnce({
      dryRun: true,
      scanned: 739,
      shifts: {},
    });
    show();
    expect(
      await screen.findByText(/category check is still being updated/),
    ).toBeTruthy();
  });

  it("offers no change for a confirmed test that stays where it is", () => {
    const confirmed = test({ decided_by: "confirmed" });
    expect(changeFor(confirmed, undefined)).toBeNull();
    expect(changeFor(confirmed, "diabetes")).toEqual({
      id: "a",
      from: "general-health",
      to: "diabetes",
    });
    // Waiting tests can be confirmed where they are.
    expect(changeFor(test(), undefined)).toEqual({
      id: "a",
      from: "general-health",
      to: "general-health",
    });
  });

  it("describes a search", () => {
    const one = review([test()]);
    expect(describeReview(one, "hba1c")).toBe('1 test matches "hba1c".');
    expect(describeReview({ ...one, matching: 0, tests: [] }, "zz")).toBe(
      'No listed test matches "zz".',
    );
    expect(describeReview({ ...one, matching: 300 }, "a")).toBe(
      '300 tests match "a". The newest 1 are shown.',
    );
  });
});

describe("category rules", () => {
  it("lists the sections with no rule that the database counted", async () => {
    // The test itself is not among the 200 the answer holds.
    edgeInvoke.mockResolvedValue(
      review([], {
        open: 260,
        sections_without_rule: [
          {
            provider_id: "medichecks",
            source_section: "wellness",
            tests: 2,
            example: "New HbA1c Test",
          },
        ],
      }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SectionMappingAuditPanel />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Sections with no rule (1)")).toBeTruthy();
    expect(
      screen.getByText("2 tests, for example New HbA1c Test"),
    ).toBeTruthy();
    expect(screen.queryByText(/has a checked rule/)).toBeNull();
  });

  it("claims no rules when they could not be read, and names no function", async () => {
    table.answer = { data: null, error: { message: "timeout" }, count: 0 };
    edgeInvoke.mockRejectedValue(
      new Error("normalize-test-categories [500]: The check did not finish."),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SectionMappingAuditPanel />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("timeout")).toBeTruthy();
    expect(screen.queryByText(/0 rules/)).toBeNull();
    cleanup();
    show();
    expect(await screen.findByText("The check did not finish.")).toBeTruthy();
    expect(screen.queryByText(/normalize-test-categories/)).toBeNull();
  });
});
