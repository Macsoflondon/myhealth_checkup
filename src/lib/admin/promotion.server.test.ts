import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: queryStub(() => ({ data: null, error: null })),
}));

import { runPromotionJob } from "./promotion.server";

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://project.example");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("does not call a job that is still at work unreachable", async () => {
  vi.stubGlobal("fetch", () =>
    Promise.reject(new DOMException("timed out", "TimeoutError")),
  );
  const slow = await runPromotionJob("me");
  expect(slow.ok).toBe(false);
  expect(slow.message).toMatch(/may still be running/);

  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));
  expect((await runPromotionJob("me")).message).toBe(
    "The promotion job could not be reached.",
  );
});
