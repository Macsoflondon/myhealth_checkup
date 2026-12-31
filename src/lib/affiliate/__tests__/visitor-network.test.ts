import { describe, expect, it } from "vitest";
import { rateLimitAddress } from "../../../../supabase/functions/_shared/client-ip";
import { visitorNetwork } from "../click-redirect";

it("the site and the edge functions count a visitor by one rule", () => {
  expect(visitorNetwork).toBe(rateLimitAddress);
});

describe.each([
  ["the site's name for it", visitorNetwork],
  ["the functions' name for it", rateLimitAddress],
])("%s", (_title, network) => {
  it("counts an IPv6 visitor by network, not by address", () => {
    const home = "2001:db8:1:2::/64";
    for (const ip of [
      "2001:db8:1:2:aaaa:bbbb:cccc:dddd",
      "2001:0DB8:0001:0002::1",
      "2001:db8:1:2::",
    ])
      expect(network(ip)).toBe(home);
    expect(network("2001:db8:1:3::1")).not.toBe(home);
    expect(network("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(network("::1")).toBe("0:0:0:0::/64");
  });
  it("leaves IPv4 and unknown visitors as they are", () => {
    expect(network("203.0.113.9")).toBe("203.0.113.9");
    expect(network("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(network("unknown")).toBe("unknown");
    expect(network("not:an:address:")).toBe("not:an:address:");
    expect(network("")).toBe("");
  });
});
