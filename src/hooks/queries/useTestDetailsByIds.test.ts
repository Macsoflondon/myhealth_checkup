import { beforeEach, describe, expect, it, vi } from "vitest";

const { from, select, inIds } = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  inIds: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));

import { testDetailsQueryOptions } from "./useTestDetailsByIds";

const uuid = "ef460159-82b6-4407-bca1-467ebad44d1f";

describe("test details UUID guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    from.mockReturnValue({ select });
    select.mockReturnValue({ in: inIds });
    inIds.mockResolvedValue({ data: [], error: null });
  });

  it.each([
    { ids: [] },
    { ids: ["real-1"] },
    { ids: ["hiv-blood-test", "", "unlisted-randox"] },
  ])("skips the query when no UUIDs remain in $ids", async ({ ids }) => {
    const options = testDetailsQueryOptions(ids);
    expect(options.enabled).toBe(false);
    expect(await options.queryFn()).toEqual({});
    expect(from).not.toHaveBeenCalled();
  });

  it("queries only UUIDs after stripping collection variants and deduplicating", async () => {
    const options = testDetailsQueryOptions([
      "real-1",
      uuid,
      `${uuid}::clinic`,
      "hiv-blood-test",
    ]);
    expect(options.enabled).toBe(true);
    expect(options.queryKey).toEqual(["test-details", [uuid]]);
    await options.queryFn();
    expect(from).toHaveBeenCalledWith("provider_tests");
    expect(inIds).toHaveBeenCalledWith("id", [uuid]);
  });

  it("preserves valid uppercase UUIDs and returned details", async () => {
    const id = uuid.toUpperCase();
    inIds.mockResolvedValue({
      data: [{ id, description: "Provider text", biomarkers_list: ["HIV"] }],
      error: null,
    });
    expect(await testDetailsQueryOptions([id]).queryFn()).toEqual({
      [id]: {
        description: "Provider text",
        biomarkersList: ["HIV"],
      },
    });
    expect(inIds).toHaveBeenCalledWith("id", [id]);
  });

  it("asks for at most 200 ids in one request, and joins the answers", async () => {
    const many = Array.from(
      { length: 450 },
      (_, i) => `ef460159-82b6-4407-bca1-${String(i).padStart(12, "0")}`,
    );
    inIds.mockImplementation(async (_column: string, batch: string[]) => ({
      data: batch.map((id) => ({ id, description: id, biomarkers_list: null })),
      error: null,
    }));
    const map = await testDetailsQueryOptions(many).queryFn();
    expect(inIds.mock.calls.map(([, batch]) => batch.length)).toEqual([
      200, 200, 50,
    ]);
    expect(Object.keys(map)).toHaveLength(450);
  });

  it("fails as a whole when one batch fails", async () => {
    const many = Array.from(
      { length: 201 },
      (_, i) => `ff460159-82b6-4407-bca1-${String(i).padStart(12, "0")}`,
    );
    inIds
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: null, error: new Error("down") });
    await expect(testDetailsQueryOptions(many).queryFn()).rejects.toThrow();
  });
});
