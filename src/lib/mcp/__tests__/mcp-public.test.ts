import { describe, expect, it, vi } from "vitest";
import publicMcp, { PUBLIC_TOOLS } from "../public";
import {
  clientIp,
  clientKeyFor,
  hmacHex,
  installDenoServeRateLimit,
  secondsLeftInWindow,
  withRateLimit,
} from "../rate-limit";

const EXPECTED = [
  "search_tests",
  "get_test",
  "list_providers",
  "list_categories",
  "get_provider",
  "compare_tests",
  "find_tests_by_biomarker",
];

describe("public MCP server", () => {
  it("registers exactly the seven catalogue tools", () => {
    const names = PUBLIC_TOOLS.map((t) => t.name);
    expect(names).toHaveLength(7);
    expect([...names].sort()).toEqual([...EXPECTED].sort());
  });

  it("has no favourites or admin tools", () => {
    const names = PUBLIC_TOOLS.map((t) => t.name).join(" ");
    expect(names).not.toMatch(/favourite/);
    for (const admin of [
      "get_platform_health",
      "list_scraper_alerts",
      "get_catalogue_coverage",
      "list_stale_tests",
      "get_data_quality",
      "get_price_movements",
      "get_security_posture",
      "get_performance_summary",
      "get_business_summary",
      "get_admin_audit_trail",
    ])
      expect(names).not.toContain(admin);
  });

  it("has no authentication configured and all tools are read-only", () => {
    const def = publicMcp as unknown as { auth?: unknown };
    expect(def.auth).toBeUndefined();
    for (const t of PUBLIC_TOOLS)
      expect(t.annotations?.readOnlyHint).toBe(true);
  });
});

describe("rate limiter", () => {
  const post = (headers: Record<string, string> = {}) =>
    new Request("https://x/mcp", { method: "POST", headers });

  it("keys the caller by an HMAC-SHA-256 of the trusted IP, never the IP", async () => {
    // RFC 4231 test case 2.
    expect(await hmacHex("Jefe", "what do ya want for nothing?")).toBe(
      "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
    );
    const key = await clientKeyFor(
      new Headers({ "cf-connecting-ip": "8.8.8.8" }),
      "secret",
    );
    expect(key).toBe(await hmacHex("secret", "8.8.8.8"));
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toContain("8.8.8.8");
  });

  it("uses the literal key unknown when no trusted IP is present", async () => {
    expect(
      await clientKeyFor(new Headers({ "x-forwarded-for": "9.9.9.9" }), "s"),
    ).toBe("unknown");
  });

  it("reads the client IP from proxy headers", () => {
    expect(
      clientIp(new Headers({ "x-forwarded-for": "9.9.9.9, 10.0.0.1" })),
    ).toBeNull();
    expect(clientIp(new Headers({ "cf-connecting-ip": "8.8.8.8" }))).toBe(
      "8.8.8.8",
    );
    expect(clientIp(new Headers())).toBeNull();
  });

  it("reports the seconds left in the current 60-second window", () => {
    expect(secondsLeftInWindow(120_000)).toBe(60);
    expect(secondsLeftInWindow(130_000)).toBe(50);
    expect(secondsLeftInWindow(179_999)).toBe(1);
  });

  it("returns HTTP 429 with Retry-After when the shared counter says no", async () => {
    const inner = vi.fn(async () => new Response("ok"));
    const check = vi.fn(async () => false);
    const handler = withRateLimit(inner, {
      check,
      secret: () => "secret",
      now: () => 135_000,
    });
    const res = await handler(post({ "cf-connecting-ip": "1.1.1.1" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("45");
    expect(check).toHaveBeenCalledWith(await hmacHex("secret", "1.1.1.1"));
    expect(inner).not.toHaveBeenCalled();
  });

  it("passes requests within the limit and skips preflights", async () => {
    const inner = vi.fn(async () => new Response("ok"));
    const check = vi.fn(async () => true);
    const handler = withRateLimit(inner, { check, secret: () => "secret" });
    expect((await handler(post())).status).toBe(200);
    expect(check).toHaveBeenCalledWith("unknown");
    const pre = new Request("https://x/mcp", { method: "OPTIONS" });
    expect((await handler(pre)).status).toBe(200);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("allows the request and warns without the IP when the counter fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const inner = vi.fn(async () => new Response("ok"));
    const handler = withRateLimit(inner, {
      check: async () => {
        throw new Error("down");
      },
      secret: () => "secret",
    });
    const res = await handler(post({ "cf-connecting-ip": "7.7.7.7" }));
    expect(res.status).toBe(200);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("7.7.7.7");
    warn.mockRestore();
  });

  it("wraps Deno.serve only when Deno exists", () => {
    expect(installDenoServeRateLimit({})).toBe(false);
    const serve = vi.fn();
    const fake = { Deno: { serve } };
    expect(installDenoServeRateLimit(fake)).toBe(true);
    fake.Deno.serve(() => new Response("ok"));
    expect(serve).toHaveBeenCalledTimes(1);
  });
});
