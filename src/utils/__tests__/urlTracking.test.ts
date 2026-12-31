import { describe, expect, it } from "vitest";

import { buildProviderBookingUrl, toHttpsUrl } from "../urlTracking";

describe("toHttpsUrl", () => {
  it("keeps a bare host unchanged apart from the protocol", () => {
    expect(toHttpsUrl("lolahealth.com")).toBe("https://lolahealth.com");
  });

  it("keeps a host with a path", () => {
    expect(toHttpsUrl("randoxhealth.com/en-GB")).toBe(
      "https://randoxhealth.com/en-GB",
    );
  });

  it("strips an existing https:// prefix", () => {
    expect(toHttpsUrl("https://lolahealth.com")).toBe("https://lolahealth.com");
  });

  it("strips an existing http:// prefix", () => {
    expect(toHttpsUrl("http://lolahealth.com")).toBe("https://lolahealth.com");
  });

  it("trims surrounding whitespace", () => {
    expect(toHttpsUrl("  lolahealth.com  ")).toBe("https://lolahealth.com");
  });

  it("never produces a doubled protocol", () => {
    const inputs = [
      "lolahealth.com",
      "randoxhealth.com/en-GB",
      "https://lolahealth.com",
      "http://lolahealth.com",
      "  https://lolahealth.com  ",
    ];
    for (const input of inputs) {
      expect(toHttpsUrl(input)).not.toContain("https://https");
    }
  });
});

describe("the test name a provider receives", () => {
  const content = (name: string | undefined, url = "https://a.example/p?v=1") =>
    new URL(buildProviderBookingUrl(url, "randox", name)).searchParams.get(
      "utm_content",
    );

  it.each([
    "Iron Blood Test",
    "Vitamin B12 & Folate",
    "Omega 3/6 Ratio",
    "Omega-3 100% Check",
    "Everyman™ Complete",
    "Müllerian Hormone (AMH)",
    "A+B = C? #1 | D — E",
    "%20 is not a space",
  ])("decodes once to %s", (name) => {
    expect(content(name)).toBe(name);
    // A page address that cannot be parsed takes the other path.
    const [, query] = buildProviderBookingUrl("/p", "randox", name).split("?");
    expect(new URLSearchParams(query).get("utm_content")).toBe(name);
  });

  it("cuts a long name at 50 characters and never inside one", () => {
    const name = "x".repeat(49) + "🧬" + "y".repeat(20);
    expect(content(name)).toBe("x".repeat(49) + "🧬");
  });

  it("leaves the field out when there is no name, and keeps the page's own", () => {
    expect(content(undefined)).toBeNull();
    expect(content("")).toBeNull();
    const url = new URL(
      buildProviderBookingUrl("https://a.example/p?v=1", "randox", "A B"),
    );
    expect(url.searchParams.get("v")).toBe("1");
  });
});
