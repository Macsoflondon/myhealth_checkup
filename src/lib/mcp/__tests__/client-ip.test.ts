import { describe, expect, it } from "vitest";
import { ipRateKey } from "../../../../supabase/functions/_shared/rate-limit";
import { clientIp, hmacHex, secondsLeftInWindow } from "../rate-limit";

describe("trusted client address", () => {
  it("ignores a caller-sent X-Forwarded-For", () => {
    expect(
      clientIp(new Headers({ "x-forwarded-for": "203.0.113.77" })),
    ).toBeNull();
  });
  it("prefers trimmed cf-connecting-ip", () => {
    expect(
      clientIp(
        new Headers({
          "cf-connecting-ip": " 192.0.2.1 ",
          "x-real-ip": "192.0.2.2",
          "x-forwarded-for": "203.0.113.77",
        }),
      ),
    ).toBe("192.0.2.1");
  });
  it("falls back to x-real-ip", () => {
    expect(clientIp(new Headers({ "x-real-ip": " 2001:db8::1 " }))).toBe(
      "2001:db8::1",
    );
  });
  it.each([
    "",
    "unknown",
    "256.0.0.1",
    "01.2.3.4",
    "127.1",
    "192.0.2.1:80",
    "192.0.2.1, 192.0.2.2",
    "[::1]",
    "::gg",
    "1:2:3",
    "1:2:3:4:5:6:7:8:9",
    "fe80::1%eth0",
    "https://example.com",
  ])('rejects invalid address "%s"', (value) => {
    expect(
      clientIp(new Headers({ "cf-connecting-ip": value, "x-real-ip": value })),
    ).toBeNull();
  });
  it.each([
    "0.0.0.0",
    "255.255.255.255",
    "::",
    "::1",
    "2001:db8:0:1:2:3:4:5",
    "::ffff:192.0.2.1",
  ])('accepts IP literal "%s"', (value) => {
    expect(clientIp(new Headers({ "cf-connecting-ip": value }))).toBe(value);
  });
  it("uses a valid gateway fallback when the Cloudflare value is invalid", () => {
    expect(
      clientIp(
        new Headers({
          "cf-connecting-ip": "invalid",
          "x-real-ip": "192.0.2.2",
        }),
      ),
    ).toBe("192.0.2.2");
  });
});

describe("a limit by address", () => {
  it("is keyed by an HMAC-SHA-256 under the secret", async () => {
    // RFC 4231, test case 2: a value from outside the code under test.
    expect(await hmacHex("Jefe", "what do ya want for nothing?")).toBe(
      "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
    );
  });

  const key = (ip: string) =>
    ipRateKey(new Headers({ "cf-connecting-ip": ip }), "secret");

  it("counts one home IPv6 connection as one caller, whichever address it uses", async () => {
    // Before 31/12/2026 each of its 2^64 addresses had a limit of its own.
    const first = await key("2001:db8:1:2::1");
    expect(first).toBe(await hmacHex("secret", "2001:db8:1:2::/64"));
    expect(await key("2001:db8:1:2:dead:beef:0:1")).toBe(first);
    expect(await key("2001:0DB8:0001:0002:ffff:ffff:ffff:ffff")).toBe(first);
    expect(await key("2001:db8:1:3::1")).not.toBe(first);
  });

  it("counts an IPv4 caller as before, however the address is written", async () => {
    expect(await key("203.0.113.9")).toBe(
      await hmacHex("secret", "203.0.113.9"),
    );
    expect(await key("::ffff:203.0.113.9")).toBe(await key("203.0.113.9"));
  });
});

it("reports the seconds left in the current 60-second window", () => {
  expect(secondsLeftInWindow(120_000)).toBe(60);
  expect(secondsLeftInWindow(130_000)).toBe(50);
  expect(secondsLeftInWindow(179_999)).toBe(1);
});
