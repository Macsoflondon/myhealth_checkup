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

  it("counts one IPv6 connection as one visitor, whichever of its addresses it uses", async () => {
    const hit = vi.fn(async (_key: string) => true);
    for (const ip of ["2001:db8:1:2::1", "2001:db8:1:2:dead:beef:0:1"])
      await sharedRateLimit(post({ "cf-connecting-ip": ip }), OPTIONS, {
        secret: "secret",
        hit,
      });
    await sharedRateLimit(
      post({ "cf-connecting-ip": "2001:db8:1:3::1" }),
      OPTIONS,
      { secret: "secret", hit },
    );
    const keys = hit.mock.calls.map((call) => call[0]);
    expect(keys[0]).toBe(await hmacHex("secret", "2001:db8:1:2::/64"));
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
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
  it("declares 10 a minute, 30 an hour and 100 a day per address, and 300 an hour in total", async () => {
    const { ASSISTANT_RATE_RULES } =
      await import("@/lib/assistant/assistant-rate");
    expect(ASSISTANT_RATE_RULES).toEqual([
      { endpoint: "site-assistant", limit: 10 },
      {
        endpoint: "site-assistant-daily",
        limit: 30,
        windowSeconds: 3600,
        perDay: 100,
      },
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
      { secret: "secret", hit, today: async () => 100 },
    );
    const address = await hmacHex("secret", "8.8.8.8");
    expect(result).toEqual({ outcome: "allowed" });
    expect(hit.mock.calls).toEqual([
      [address, { endpoint: "site-assistant", limit: 10, windowSeconds: 60 }],
      [
        address,
        { endpoint: "site-assistant-daily", limit: 30, windowSeconds: 3600 },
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
        options.endpoint !== "site-assistant-daily",
    );
    const result = await sharedRateLimitSeries(post(), ASSISTANT_RATE_RULES, {
      secret: "secret",
      hit,
    });
    expect(result.outcome).toBe("limited");
    expect(result.outcome === "limited" && result.rule.endpoint).toBe(
      "site-assistant-daily",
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
        today: async () => 1,
      }),
    ).toEqual({ outcome: "unavailable" });
  });

  it("stops one address at 100 a day, and fails closed when the day cannot be read", async () => {
    const { sharedRateLimitSeries } = await import("../shared-rate-limit");
    const { ASSISTANT_RATE_RULES } =
      await import("@/lib/assistant/assistant-rate");
    const hit = vi.fn(async () => true);
    const today = vi.fn(async () => 101);
    const run = (deps: { today?: () => Promise<number> }) =>
      sharedRateLimitSeries(
        post({ "cf-connecting-ip": "8.8.8.8" }),
        ASSISTANT_RATE_RULES,
        { secret: "secret", hit, ...deps },
      );
    expect(await run({ today })).toMatchObject({
      outcome: "limited_today",
      rule: { endpoint: "site-assistant-daily" },
    });
    expect(today).toHaveBeenCalledWith(
      await hmacHex("secret", "8.8.8.8"),
      "site-assistant-daily",
    );
    // The site's shared allowance is not touched.
    expect(hit).toHaveBeenCalledTimes(2);
    for (const deps of [{}, { today: () => Promise.reject(new Error("down")) }])
      expect(await run(deps)).toEqual({ outcome: "unavailable" });
  });

  it("names every daily rule so that the clean-up job keeps its rows", async () => {
    const { ASSISTANT_RATE_RULES } =
      await import("@/lib/assistant/assistant-rate");
    for (const { endpoint, perDay } of ASSISTANT_RATE_RULES)
      if (perDay !== undefined) expect(endpoint).toMatch(/-daily$/);
  });
});
