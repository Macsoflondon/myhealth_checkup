import { describe, expect, it } from "vitest";
import {
  createProviderRatingLookup,
  formatCheckedDate,
  formatReviewCount,
} from "@/lib/provider-rating-lookup";
import {
  providerPageDescription,
  providerPageTitle,
} from "@/lib/seo/provider-page-description";
import { normalizeProviderId, PROVIDER_NAMES } from "@/constants/providers";
import {
  MAX_RATING_AGE_DAYS,
  toLiveRatings,
} from "@/services/provider-ratings-service";

const CHECKED = "2026-11-09T18:00:00Z";
const daysAfter = (days: number) => Date.parse(CHECKED) + days * 86_400_000;
const rows = toLiveRatings(
  [
    {
      provider_id: "medichecks",
      source: "trustpilot",
      source_url: "https://uk.trustpilot.com/review/www.medichecks.com",
      rating: 4.5,
      review_count: 2759,
      checked_at: "2026-11-09T18:00:00Z",
    },
    {
      provider_id: "goodbody-clinic",
      source: "trustpilot",
      source_url: null,
      rating: 4.8,
      review_count: 3600,
      checked_at: CHECKED,
    },
    {
      provider_id: "randox",
      source: "trustpilot",
      source_url: null,
      rating: 4.7,
      review_count: 100,
      checked_at: CHECKED,
    },
    {
      provider_id: "clinilabs",
      source: "trustpilot",
      source_url: null,
      rating: null,
      review_count: null,
      checked_at: CHECKED,
    },
  ],
  daysAfter(50),
);

describe("provider rating lookup", () => {
  const get = createProviderRatingLookup(rows);
  it("drops rows without a verified rating", () => {
    expect(get("clinilabs")).toBeNull();
  });
  it("resolves IDs, aliases and display names", () => {
    expect(get("medichecks")?.rating).toBe(4.5);
    expect(get("goodbody")?.providerId).toBe("goodbody-clinic");
    expect(get("randox-health")?.providerId).toBe("randox");
    expect(get("Lola Health")).toBeNull();
    expect(get("Randox Health")?.providerId).toBe("randox");
  });
  it("returns null for providers with no row (no hardcoded fallbacks)", () => {
    expect(get("onedaytests")).toBeNull();
    expect(get("the-doctors-laboratory")).toBeNull();
    expect(createProviderRatingLookup([])("medichecks")).toBeNull();
  });
  it("formats count and checked date", () => {
    expect(formatReviewCount(2759)).toBe("2,759");
    expect(formatCheckedDate("2026-11-09T18:00:00Z")).toBe("09/11/2026");
    expect(formatCheckedDate(null)).toBeNull();
    expect(formatCheckedDate("not a date")).toBeNull();
  });
  it("finds every provider by the name shown on the site", () => {
    const all = toLiveRatings(
      Object.keys(PROVIDER_NAMES).map((provider_id) => ({
        provider_id,
        source: "trustpilot",
        source_url: null,
        rating: 4,
        review_count: 10,
        checked_at: CHECKED,
      })),
      daysAfter(1),
    );
    const find = createProviderRatingLookup(all);
    // Old ids such as randox-health carry the same label as the current one.
    for (const [id, name] of Object.entries(PROVIDER_NAMES))
      expect(find(name)?.providerId, name).toBe(normalizeProviderId(id));
  });
});

describe("a rating too old to trust, or with no check date", () => {
  const row = {
    provider_id: "medichecks",
    source: "trustpilot",
    source_url: null,
    rating: 4.5,
    review_count: 2819,
  };
  const at = (checked_at: string | null, now: number) =>
    toLiveRatings([{ ...row, checked_at }], now).length;
  it("is not shown", () => {
    expect(at(CHECKED, daysAfter(MAX_RATING_AGE_DAYS))).toBe(1);
    expect(at(CHECKED, daysAfter(MAX_RATING_AGE_DAYS) + 1)).toBe(0);
    expect(at(null, daysAfter(0))).toBe(0);
    expect(at("not a date", daysAfter(0))).toBe(0);
  });
  it("shows the ratings of 09/11/2026 until 08/01/2027", () => {
    expect(at(CHECKED, Date.parse("2027-01-08T12:00:00Z"))).toBe(1);
    expect(at(CHECKED, Date.parse("2027-01-09T12:00:00Z"))).toBe(0);
  });
});

describe("providerPageDescription", () => {
  it("gives a rating with its source and date, never cut off", () => {
    expect(providerPageDescription("Medichecks", rows[0]!)).toBe(
      "Medichecks private health tests compared: prices, sample options, result times. Rated 4.5/5 from 2,759 Trustpilot reviews, checked 09/11/2026.",
    );
    for (const name of Object.values(PROVIDER_NAMES)) {
      const long = { ...rows[0]!, reviewCount: 28_400 };
      expect(
        providerPageDescription(name, long).length,
        name,
      ).toBeLessThanOrEqual(160);
      expect(providerPageDescription(name, null)).not.toMatch(/rated|review/i);
      expect(providerPageDescription(name, null).length).toBeLessThanOrEqual(
        160,
      );
      // No promise about what a provider holds: the record decides that.
      expect(providerPageDescription(name, long)).not.toMatch(
        /accredit|UKAS|CQC/i,
      );
      expect(providerPageDescription(name, null)).not.toMatch(
        /accredit|UKAS|CQC/i,
      );
      // The site holds no reviews of its own, so the title promises none.
      expect(providerPageTitle(name)).toBe(`${name} tests and prices`);
    }
  });
});
