import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TestProviders } from "@/test/test-providers";
import AdminTestMapperPage from "./AdminTestMapperPage";
import { MAPPER_ANSWER_SHAPE } from "../../supabase/functions/_shared/test-mapper-shape";

const api = vi.hoisted(() => ({ edgeInvoke: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/edgeInvoke", () => ({ edgeInvoke: api.edgeInvoke }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: api.rpc },
}));

const test = (name: string, over: object = {}) => ({
  provider_id: "randox",
  name,
  price: 45,
  url: "https://randoxhealth.com/x",
  biomarkers: ["Iron", "Ferritin"],
  biomarker_count: 2,
  ...over,
});
const suggestion = (
  id: string,
  verdict: "same" | "close" | "none",
  over: object = {},
) => ({
  test: { ...test(`Test ${id}`), id, master_id: `own-${id}` },
  master:
    verdict === "none"
      ? null
      : {
          id: `m-${id}`,
          name: `Master ${id}`,
          category: "vitamins",
          tests: [
            test(`Other ${id}`, {
              provider_id: "medichecks",
              price: 39,
              biomarkers: ["Iron", "Transferrin"],
            }),
            test(`Unknown ${id}`, {
              provider_id: "clinilabs",
              price: null,
              url: null,
              biomarkers: [],
              biomarker_count: null,
            }),
          ],
        },
  verdict,
  reason: `Reason ${id}.`,
  by: "ai",
  ...over,
});
const ANSWER = {
  suggestions: [suggestion("a", "same"), suggestion("c", "none")],
  next: "c",
};
const COUNTS = { listed: 765, alone: 597, grouped: 168, unlinked: 0 };

const show = () => {
  render(<AdminTestMapperPage />, { wrapper: TestProviders });
  return userEvent.setup();
};
const press = (user: ReturnType<typeof show>, name: string) =>
  screen.findByRole("button", { name }).then((button) => user.click(button));
/** A comparison uses AI credits, so it starts only after a yes. */
const compare = async (user: ReturnType<typeof show>, name: string) => {
  const before = api.edgeInvoke.mock.calls.length;
  await press(user, name);
  expect(await screen.findByRole("alertdialog")).toHaveTextContent(
    "uses Lovable AI credits",
  );
  expect(api.edgeInvoke).toHaveBeenCalledTimes(before);
  await press(user, "Compare them");
};

describe("test mapper page", () => {
  beforeEach(() => {
    api.edgeInvoke.mockReset();
    api.rpc.mockReset().mockResolvedValue({ data: COUNTS, error: null });
  });

  it("shows both tests, and groups them only after a yes to that one", async () => {
    api.edgeInvoke.mockResolvedValueOnce(ANSWER).mockResolvedValueOnce({
      test_id: "a",
      test_name: "Test a",
      from_master_id: "own-a",
      to_master_id: "m-a",
      master_name: "Master a",
    });
    const user = show();
    expect(
      await screen.findByText(/597 of 765 listed tests sit alone/),
    ).toBeInTheDocument();
    expect(api.rpc).toHaveBeenCalledWith("admin_test_mapper_counts");

    await compare(user, "Suggest matches");
    expect(api.edgeInvoke).toHaveBeenLastCalledWith("ai-test-mapper", {
      action: "suggest",
      limit: 10,
      after: null,
      batchSize: 0,
      // The answer this page reads. The function refuses any other.
      shape: MAPPER_ANSWER_SHAPE,
    });
    // One button, for the one that has a match.
    await press(user, "Group these tests");
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(api.edgeInvoke).toHaveBeenCalledTimes(1);
    // Names, prices and lists of both sides, before the yes.
    expect(dialog.getByText("Test a")).toBeInTheDocument();
    expect(dialog.getByText(/Listed price £45/)).toBeInTheDocument();
    expect(dialog.getByText("Other a")).toBeInTheDocument();
    expect(dialog.getByText(/Listed price £39/)).toBeInTheDocument();
    expect(dialog.getByText("Ferritin").tagName).toBe("STRONG");
    expect(dialog.getByText("Transferrin").tagName).toBe("STRONG");
    // What is not known says so.
    expect(
      dialog.getByText(/Price not stated · Biomarkers not stated/),
    ).toBeInTheDocument();

    await user.click(dialog.getByRole("button", { name: "Yes, group them" }));
    expect(api.edgeInvoke).toHaveBeenLastCalledWith("ai-test-mapper", {
      action: "save",
      confirm: true,
      test_id: "a",
      from_id: "own-a",
      to_id: "m-a",
      batchSize: 0,
      // The answer this page reads. The function refuses any other.
      shape: MAPPER_ANSWER_SHAPE,
    });
    expect(await screen.findByText(/Saved\. This test is now/)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Group these tests" }),
    ).toBeNull();
  });

  it("puts a test back", async () => {
    const moved = (from: string, to: string) => ({
      test_id: "a",
      test_name: "Test a",
      from_master_id: from,
      to_master_id: to,
      master_name: "x",
    });
    api.edgeInvoke
      .mockResolvedValueOnce(ANSWER)
      .mockResolvedValueOnce(moved("own-a", "m-a"))
      .mockResolvedValueOnce(moved("m-a", "own-a"));
    const user = show();
    await compare(user, "Suggest matches");
    await press(user, "Group these tests");
    await press(user, "Yes, group them");
    await press(user, "Put it back");
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Put it back",
      }),
    );
    expect(api.edgeInvoke).toHaveBeenLastCalledWith(
      "ai-test-mapper",
      expect.objectContaining({ from_id: "m-a", to_id: "own-a" }),
    );
    expect(
      await screen.findByRole("button", { name: "Group these tests" }),
    ).toBeEnabled();
  });

  it("shows a refusal beside its test and keeps the button", async () => {
    api.edgeInvoke
      .mockResolvedValueOnce(ANSWER)
      .mockRejectedValueOnce(new Error("The promotion job is linking tests."));
    const user = show();
    await compare(user, "Suggest matches");
    await press(user, "Group these tests");
    await press(user, "Yes, group them");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The promotion job is linking tests.",
    );
    expect(
      screen.getByRole("button", { name: "Group these tests" }),
    ).toBeEnabled();
  });

  it("goes on to the next tests, and shows a failure in words", async () => {
    api.rpc.mockResolvedValue({
      data: null,
      error: { message: "x", code: "PGRST202" },
    });
    api.edgeInvoke
      .mockResolvedValueOnce(ANSWER)
      .mockRejectedValueOnce(new Error("The AI account is out of credits."))
      .mockResolvedValueOnce({ total_processed: 3 });
    const user = show();
    expect(await screen.findByText(/Not available yet/)).toBeInTheDocument();
    expect(screen.queryByText(/sit alone on their/)).toBeNull();
    await compare(user, "Suggest matches");
    await compare(user, "Next 10 tests");
    expect(api.edgeInvoke).toHaveBeenLastCalledWith(
      "ai-test-mapper",
      expect.objectContaining({ after: "c" }),
    );
    expect(await screen.findByText(/out of credits/)).toBeInTheDocument();
    await compare(user, "Suggest matches");
    expect(await screen.findByText(/still being updated/)).toBeInTheDocument();
  });
});
