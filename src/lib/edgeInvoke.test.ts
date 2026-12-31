import { FunctionsFetchError } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke } },
}));

import { edgeInvoke } from "./edgeInvoke";

beforeEach(() => {
  invoke.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
const aborted = new DOMException("This operation was aborted", "AbortError");

it("says a call ran out of time, and that it may still be running", async () => {
  invoke.mockResolvedValue({
    data: null,
    error: new FunctionsFetchError(aborted),
  });
  await expect(
    edgeInvoke("indexnow-submit", {}, { timeoutMs: 150_000 }),
  ).rejects.toThrow(
    "No answer came within 150 seconds. It may still be running, so look for its result before you start it again.",
  );
  expect(invoke).toHaveBeenCalledWith("indexnow-submit", {
    body: {},
    timeout: 150_000,
  });
});

it("still calls a lost connection a lost connection", async () => {
  invoke.mockResolvedValue({
    data: null,
    error: new FunctionsFetchError(new TypeError("Failed to fetch")),
  });
  await expect(
    edgeInvoke("indexnow-submit", {}, { timeoutMs: 150_000 }),
  ).rejects.toThrow("Network error reaching indexnow-submit");
});
