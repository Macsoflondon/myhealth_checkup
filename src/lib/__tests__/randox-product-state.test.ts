import { describe, expect, it } from "vitest";
import { parseRandoxOwnDescription } from "../../../supabase/functions/_shared/scrape/randox-product-state";

const OWN =
  "Learn more about your ovarian reserve and if its normal for your age with our convenient AMH test.";
const CROSS_SELL =
  "A comprehensive female health test measuring up to 150 data points, delivering fast, actionable insights with results beginning to arrive soon after your sample reaches our lab.";

const page = (key: string, description: unknown) =>
  `<html><body><script id="ng-state" type="application/json">${JSON.stringify({
    "ssr-path": "/product/clinic/amh-test",
    [key]: {
      name: "AMH Test",
      description,
      whats_included: [{ id: "2", description: "AMH", is_panel: true }],
      interested_services: [
        { id: "53", name: "Everywoman Complete", description: CROSS_SELL },
      ],
    },
  })}</script></body></html>`;

describe("parseRandoxOwnDescription", () => {
  it("returns the product's own description, not a longer cross-sell one", () => {
    expect(parseRandoxOwnDescription(page("service-details", OWN))).toBe(OWN);
  });

  it("reads home kit pages from their own record", () => {
    expect(parseRandoxOwnDescription(page("htk-details", OWN))).toBe(OWN);
  });

  it("returns null when the page has no product record or description", () => {
    expect(parseRandoxOwnDescription("<html></html>")).toBeNull();
    expect(parseRandoxOwnDescription(page("other", OWN))).toBeNull();
    expect(parseRandoxOwnDescription(page("service-details", ""))).toBeNull();
    expect(parseRandoxOwnDescription(page("service-details", 5))).toBeNull();
    expect(
      parseRandoxOwnDescription('<script id="ng-state">{broken</script>'),
    ).toBeNull();
  });
});
