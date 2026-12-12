import { describe, expect, it, vi } from "vitest";
import { hmacHex } from "@/lib/mcp/rate-limit";
import { sharedRateLimit } from "../shared-rate-limit";

const OPTIONS = { endpoint: "site-assistant", limit: 10 };
const post = (headers: Record<string, string> = {}) =>
  new Request("https://x/api/public/assistant", { method: "POST", headers });

describe("shared rate limit for paid public endpoints", () => {
  it("counts the visitor by an HMAC of the trusted IP, 10 per 60 seconds", async () => {
    const hit = vi.fn(async (_key: string) => true);
    const outcome = await sharedRateLimit(
      post({ "cf-connecting-ip": "8.8.8.8" }),
      OPTIONS,
      { secret: "secret", hit },
    );
    expect(outcome).toBe("allowed");
    expect(hit).toHaveBeenCalledWith(await hmacHex("secret", "8.8.8.8"), {
      endpoint: "site-assistant",
      limit: 10,
      windowSeconds: 60,
    });
    expect(JSON.stringify(hit.mock.calls)).not.toContain("8.8.8.8");
  });

  it("uses the key unknown when no trusted IP is present", async () => {
    const hit = vi.fn(async (_key: string) => true);
    await sharedRateLimit(post({ "x-forwarded-for": "9.9.9.9" }), OPTIONS, {
      secret: "secret",
      hit,
    });
    expect(hit.mock.calls[0]?.[0]).toBe("unknown");
  });

  it("reports limited when the counter says the visitor is over the limit", async () => {
    expect(
      await sharedRateLimit(post(), OPTIONS, {
        secret: "secret",
        hit: async () => false,
      }),
    ).toBe("limited");
  });

  it("fails closed when the counter errors or the service key is missing", async () => {
    expect(
      await sharedRateLimit(post(), OPTIONS, {
        secret: "secret",
        hit: async () => {
          throw new Error("down");
        },
      }),
    ).toBe("unavailable");
    expect(
      await sharedRateLimit(post(), OPTIONS, {
        secret: undefined,
        hit: async () => true,
      }),
    ).toBe("unavailable");
    expect(
      await sharedRateLimit(post(), OPTIONS, { secret: "secret", hit: null }),
    ).toBe("unavailable");
  });
});
