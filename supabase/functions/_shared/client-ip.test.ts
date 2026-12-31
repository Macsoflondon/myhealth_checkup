import { assertEquals } from "jsr:@std/assert@1.0.19";
import { clientIp, clientRateAddress, rateLimitAddress } from "./client-ip.ts";

Deno.test("caller-sent X-Forwarded-For is ignored", () => {
  assertEquals(
    clientIp(new Headers({ "x-forwarded-for": "203.0.113.77" })),
    null,
  );
});
Deno.test("cf-connecting-ip wins over gateway and forwarded headers", () => {
  assertEquals(
    clientIp(
      new Headers({
        "cf-connecting-ip": " 192.0.2.1 ",
        "x-real-ip": "192.0.2.2",
        "x-forwarded-for": "203.0.113.77",
      }),
    ),
    "192.0.2.1",
  );
});
Deno.test("x-real-ip is the validated fallback", () => {
  assertEquals(
    clientIp(new Headers({ "x-real-ip": " 2001:db8::1 " })),
    "2001:db8::1",
  );
  assertEquals(
    clientIp(
      new Headers({ "cf-connecting-ip": "invalid", "x-real-ip": "192.0.2.2" }),
    ),
    "192.0.2.2",
  );
});
for (const value of [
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
]) {
  Deno.test(`invalid IP literal is null: ${value}`, () => {
    assertEquals(
      clientIp(new Headers({ "cf-connecting-ip": value, "x-real-ip": value })),
      null,
    );
  });
}
for (const value of [
  "0.0.0.0",
  "255.255.255.255",
  "::",
  "::1",
  "2001:db8:0:1:2:3:4:5",
  "::ffff:192.0.2.1",
]) {
  Deno.test(`valid IP literal: ${value}`, () => {
    assertEquals(clientIp(new Headers({ "cf-connecting-ip": value })), value);
  });
}

// What a limit by address counts. One home IPv6 connection holds a whole /64.
Deno.test("an IPv4 address is counted as itself", () => {
  for (const ip of ["192.0.2.1", "0.0.0.0", "255.255.255.255"])
    assertEquals(rateLimitAddress(ip), ip);
});
Deno.test("every address in one IPv6 /64 is counted as one caller", () => {
  const home = [
    "2001:db8:1:2::1",
    "2001:db8:1:2:ffff:ffff:ffff:ffff",
    "2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd",
    "2001:DB8:1:2:0:0:0:9",
    "2001:db8:1:2::",
  ];
  assertEquals(
    home.map(rateLimitAddress),
    home.map(() => "2001:db8:1:2::/64"),
  );
});
Deno.test("a neighbouring /64 is another caller", () => {
  assertEquals(rateLimitAddress("2001:db8:1:3::1"), "2001:db8:1:3::/64");
  assertEquals(rateLimitAddress("2001:db8:1::1"), "2001:db8:1:0::/64");
  assertEquals(rateLimitAddress("::1"), "0:0:0:0::/64");
  assertEquals(rateLimitAddress("fe80::1"), "fe80:0:0:0::/64");
});
Deno.test("an IPv4 address written as IPv6 is that IPv4 address", () => {
  assertEquals(rateLimitAddress("::ffff:192.0.2.1"), "192.0.2.1");
  assertEquals(rateLimitAddress("::ffff:c000:201"), "192.0.2.1");
  assertEquals(rateLimitAddress("0:0:0:0:0:FFFF:192.0.2.1"), "192.0.2.1");
  // Not the mapped range: an ordinary /64.
  assertEquals(rateLimitAddress("64:ff9b::192.0.2.1"), "64:ff9b:0:0::/64");
});
Deno.test("a limit starts from the trusted header, by the same rule", () => {
  assertEquals(
    clientRateAddress(new Headers({ "cf-connecting-ip": "2001:db8:1:2::7" })),
    "2001:db8:1:2::/64",
  );
  assertEquals(
    clientRateAddress(new Headers({ "x-real-ip": "192.0.2.2" })),
    "192.0.2.2",
  );
  assertEquals(
    clientRateAddress(new Headers({ "x-forwarded-for": "2001:db8::1" })),
    null,
  );
});
