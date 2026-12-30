import { describe, expect, it } from "vitest";
import { classifyTraffic as classify } from "@/lib/affiliate/traffic-quality";

const classifyTraffic = (ua: string | null, over = false) => classify(ua, over);

const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const CHROME_DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";

describe("classifyTraffic", () => {
  it("leaves ordinary browsers unflagged", () => {
    expect(classifyTraffic(SAFARI_IPHONE)).toBeNull();
    expect(classifyTraffic(CHROME_DESKTOP)).toBeNull();
  });

  it("does not mistake a CUBOT handset for a bot", () => {
    expect(
      classifyTraffic(
        "Mozilla/5.0 (Linux; Android 13; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36",
      ),
    ).toBeNull();
  });

  it("flags automation browsers as headless", () => {
    expect(
      classifyTraffic(
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/129.0.0.0 Safari/537.36",
      ),
    ).toBe("headless");
    expect(classifyTraffic("Mozilla/5.0 Playwright/1.48")).toBe("headless");
  });

  it("flags crawlers, scripts and empty user agents as bots", () => {
    expect(
      classifyTraffic(
        "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      ),
    ).toBe("bot");
    expect(
      classifyTraffic(
        "Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)",
      ),
    ).toBe("bot");
    expect(classifyTraffic("facebookexternalhit/1.1")).toBe("bot");
    expect(classifyTraffic("curl/8.5.0")).toBe("bot");
    expect(classifyTraffic("")).toBe("bot");
    expect(classifyTraffic(null)).toBe("bot");
  });

  it("labels a browser past the address limit as burst", () => {
    expect(classifyTraffic(CHROME_DESKTOP, true)).toBe("burst");
  });

  it("keeps the more exact label when a crawler is also past the limit", () => {
    expect(classifyTraffic("curl/8.5.0", true)).toBe("bot");
    expect(classifyTraffic("Playwright/1.48", true)).toBe("headless");
  });
});
