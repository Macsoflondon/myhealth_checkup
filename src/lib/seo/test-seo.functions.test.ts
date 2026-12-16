import { beforeEach, describe, expect, it, vi } from "vitest";

const { from, select, eq, maybeSingle } = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    inputValidator: (validate: (input: unknown) => { testId: string }) => ({
      handler:
        (handler: (input: { data: { testId: string } }) => Promise<unknown>) =>
        (input: { data: unknown }) =>
          handler({ data: validate(input.data) }),
    }),
  }),
}));

import { fetchTestSeoSummary } from "./test-seo.functions";

describe("fetchTestSeoSummary UUID guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    from.mockReturnValue({ select });
    select.mockReturnValue({ eq });
    eq.mockReturnValue({ maybeSingle });
    maybeSingle.mockResolvedValue({
      data: {
        test_name: "HIV blood test",
        provider_name: "Medichecks",
        price: 59,
        biomarker_count: 1,
      },
      error: null,
    });
  });

  it.each([
    "hiv-blood-test",
    "real-1",
    "ef460159-82b6-4407-bca1-467ebad44d1g",
    "ef46015982b64407bca1467ebad44d1f",
  ])("returns null without querying for %s", async (testId) => {
    expect(await fetchTestSeoSummary({ data: { testId } })).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it.each([
    "ef460159-82b6-4407-bca1-467ebad44d1f",
    "EF460159-82B6-4407-BCA1-467EBAD44D1F",
  ])("queries and returns metadata for UUID %s", async (testId) => {
    expect(await fetchTestSeoSummary({ data: { testId } })).toEqual({
      testName: "HIV blood test",
      providerName: "Medichecks",
      price: 59,
      biomarkerCount: 1,
    });
    expect(from).toHaveBeenCalledWith("unified_provider_tests");
    expect(eq).toHaveBeenCalledWith("id", testId);
  });
});
