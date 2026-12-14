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

describe("assistant limits: per address then global", () => {
  it("declares 10 a minute and 30 an hour per address, and 300 an hour in total", async () => {
    const { ASSISTANT_RATE_RULES } =
      await import("@/lib/assistant/assistant-rate");
    expect(ASSISTANT_RATE_RULES).toEqual([
      { endpoint: "site-assistant", limit: 10 },
      { endpoint: "site-assistant-hour", limit: 30, windowSeconds: 3600 },
      {
        endpoint: "site-assistant-global",
        limit: 300,
        windowSeconds: 3600,
        clientKey: "all-visitors",
      },
    ]);
  });

  it("counts the global cap under the fixed all-visitors key", async () => {
    const { sharedRateLimitSeries } = await import("../shared-rate-limit");
    const { ASSISTANT_RATE_RULES } =
      await import("@/lib/assistant/assistant-rate");
    const hit = vi.fn(async (_key: string, _options: unknown) => true);
    const result = await sharedRateLimitSeries(
      post({ "cf-connecting-ip": "8.8.8.8" }),
      ASSISTANT_RATE_RULES,
      { secret: "secret", hit },
    );
    const address = await hmacHex("secret", "8.8.8.8");
    expect(result).toEqual({ outcome: "allowed" });
    expect(hit.mock.calls).toEqual([
      [address, { endpoint: "site-assistant", limit: 10, windowSeconds: 60 }],
      [
        address,
        { endpoint: "site-assistant-hour", limit: 30, windowSeconds: 3600 },
      ],
      [
        "all-visitors",
        { endpoint: "site-assistant-global", limit: 300, windowSeconds: 3600 },
      ],
    ]);
  });

  it("stops at the first limit reached, so a blocked caller never spends the global cap", async () => {
    const { sharedRateLimitSeries } = await import("../shared-rate-limit");
    const { ASSISTANT_RATE_RULES } =
      await import("@/lib/assistant/assistant-rate");
    const hit = vi.fn(
      async (_key: string, options: { endpoint: string }) =>
        options.endpoint !== "site-assistant-hour",
    );
    const result = await sharedRateLimitSeries(post(), ASSISTANT_RATE_RULES, {
      secret: "secret",
      hit,
    });
    expect(result.outcome).toBe("limited");
    expect(result.outcome === "limited" && result.rule.endpoint).toBe(
      "site-assistant-hour",
    );
    expect(hit).toHaveBeenCalledTimes(2);
  });

  it("fails closed when any counter is unavailable", async () => {
    const { sharedRateLimitSeries } = await import("../shared-rate-limit");
    const { ASSISTANT_RATE_RULES } =
      await import("@/lib/assistant/assistant-rate");
    const hit = vi.fn(async (_key: string, options: { endpoint: string }) => {
      if (options.endpoint === "site-assistant-global") throw new Error("down");
      return true;
    });
    expect(
      await sharedRateLimitSeries(post(), ASSISTANT_RATE_RULES, {
        secret: "secret",
        hit,
      }),
    ).toEqual({ outcome: "unavailable" });
  });
});
