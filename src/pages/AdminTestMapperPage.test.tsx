import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TestProviders } from "@/test/test-providers";
import AdminTestMapperPage from "./AdminTestMapperPage";

const edgeInvoke = vi.hoisted(() => vi.fn());
vi.mock("@/lib/edgeInvoke", () => ({ edgeInvoke }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => () => Promise.resolve({ activeTests: 739, unmapped: 313 }),
}));
vi.mock("@/lib/admin/test-mapper.functions", () => ({
  getUnmappedTestCount: vi.fn(),
}));

const suggestion = (
  id: string,
  verdict: "same" | "close" | "none",
  over: object = {},
) => ({
  test: { id, name: `Test ${id}`, provider_id: "randox" },
  master:
    verdict === "none"
      ? null
      : { id: `m-${id}`, name: `Master ${id}`, category: "vitamins" },
  verdict,
  reason: `Reason ${id}.`,
  by: "ai",
  ...over,
});
const ANSWER = {
  suggestions: [
    suggestion("a", "same"),
    suggestion("b", "close"),
    suggestion("c", "none"),
  ],
  unmapped: 313,
  next: "c",
};

describe("test mapper page", () => {
  beforeEach(() => edgeInvoke.mockReset());

  it("shows suggestions first and saves only what is ticked and confirmed", async () => {
    edgeInvoke.mockResolvedValueOnce(ANSWER).mockResolvedValueOnce({
      saved: 1,
      refused: [{ test: "Test b", reason: "It already has a mapping." }],
    });
    const user = userEvent.setup();
    render(<AdminTestMapperPage />, { wrapper: TestProviders });
    expect(
      await screen.findByText("313 of 739 listed tests have no mapping."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Suggest matches" }));
    expect(edgeInvoke).toHaveBeenLastCalledWith("ai-test-mapper", {
      action: "suggest",
      limit: 10,
      after: null,
      batchSize: 0,
    });
    // Only a clear match starts ticked. A test with no match cannot be ticked.
    expect(
      await screen.findByRole("checkbox", { name: "Map Test a" }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Map Test b" }),
    ).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Map Test c" })).toBeDisabled();

    await user.click(screen.getByRole("checkbox", { name: "Map Test b" }));
    await user.click(
      screen.getByRole("button", { name: "Save ticked mappings (2)" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(edgeInvoke).toHaveBeenCalledTimes(1);
    await user.click(
      within(dialog).getByRole("button", { name: "Save 2 mappings" }),
    );
    expect(edgeInvoke).toHaveBeenLastCalledWith("ai-test-mapper", {
      action: "save",
      confirm: true,
      mappings: [
        { test_id: "a", master_id: "m-a" },
        { test_id: "b", master_id: "m-b" },
      ],
      batchSize: 0,
    });
    expect(await screen.findByText(/1 mapping saved\./)).toBeInTheDocument();
    expect(screen.getByText(/It already has a mapping/)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("goes on to the next tests, and shows a failure in words", async () => {
    edgeInvoke
      .mockResolvedValueOnce(ANSWER)
      .mockRejectedValueOnce(new Error("The AI account is out of credits."))
      .mockResolvedValueOnce({ total_processed: 3 });
    const user = userEvent.setup();
    render(<AdminTestMapperPage />, { wrapper: TestProviders });
    await user.click(screen.getByRole("button", { name: "Suggest matches" }));
    await user.click(
      await screen.findByRole("button", { name: "Next 10 tests" }),
    );
    expect(edgeInvoke).toHaveBeenLastCalledWith(
      "ai-test-mapper",
      expect.objectContaining({ after: "c" }),
    );
    expect(await screen.findByText(/out of credits/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Suggest matches" }));
    expect(await screen.findByText(/still being updated/)).toBeInTheDocument();
  });
});
