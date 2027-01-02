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
import { toLiveRatings } from "@/services/provider-ratings-service";
import { MAX_SCORE_AGE_DAYS } from "../../../supabase/functions/_shared/review-scores";

const SITE = "https://provider.example/";
const LISTING = "https://uk.trustpilot.com/review/provider.example";
const PLACE = "https://www.google.com/maps/place/Provider";
const CHECKED = "2026-11-09T18:00:00Z";
const daysAfter = (days: number) => Date.parse(CHECKED) + days * 86_400_000;
const rows = toLiveRatings(
  [
    {
      provider_id: "medichecks",
      is_provider_stated: true,
      source: "trustpilot",
      source_url: SITE,
      listing_url: LISTING,
      rating: 4.5,
      review_count: 2759,
      checked_at: "2026-11-09T18:00:00Z",
    },
    {
      provider_id: "goodbody-clinic",
      is_provider_stated: true,
      source: "trustpilot",
      source_url: SITE,
      listing_url: LISTING,
      rating: 4.8,
      review_count: 3600,
      checked_at: CHECKED,
    },
    {
      provider_id: "randox",
      is_provider_stated: true,
      source: "trustpilot",
      source_url: SITE,
      listing_url: LISTING,
      rating: 4.7,
      review_count: 100,
      checked_at: CHECKED,
    },
    {
      provider_id: "clinilabs",
      is_provider_stated: true,
      source: "trustpilot",
      source_url: SITE,
      listing_url: LISTING,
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
        is_provider_stated: true,
        source: "trustpilot",
        source_url: SITE,
        listing_url: LISTING,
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
    is_provider_stated: true,
    source: "trustpilot",
    source_url: SITE,
    listing_url: LISTING,
    rating: 4.5,
    review_count: 2819,
  };
  const at = (checked_at: string | null, now: number) =>
    toLiveRatings([{ ...row, checked_at }], now).length;
  it("is not shown", () => {
    expect(at(CHECKED, daysAfter(MAX_SCORE_AGE_DAYS))).toBe(1);
    expect(at(CHECKED, daysAfter(MAX_SCORE_AGE_DAYS) + 1)).toBe(0);
    expect(at(null, daysAfter(0))).toBe(0);
    expect(at("not a date", daysAfter(0))).toBe(0);
  });
  it("is shown for 60 days from the day it was checked", () => {
    expect(at(CHECKED, Date.parse("2027-01-08T12:00:00Z"))).toBe(1);
    expect(at(CHECKED, Date.parse("2027-01-09T12:00:00Z"))).toBe(0);
  });
});

describe("a provider-stated rating", () => {
  const row = {
    provider_id: "clinilabs",
    is_provider_stated: true,
    source: "google" as string | null,
    source_url: SITE as string | null,
    listing_url: PLACE as string | null,
    rating: 4.9 as number | null,
    review_count: 383 as number | null,
    checked_at: CHECKED,
  };
  const live = (change: Partial<typeof row>) =>
    toLiveRatings([{ ...row, ...change }], daysAfter(1));
  it("names its platform and page, and needs no number of reviews", () => {
    expect(live({})[0]).toMatchObject({
      platform: "Google",
      sourceUrl: SITE,
      listingUrl: PLACE,
      reviewCount: 383,
    });
    const feefo = {
      source: "feefo",
      listing_url: "https://www.feefo.com/en-GB/reviews/provider",
    };
    expect(live({ ...feefo, review_count: null })[0]).toMatchObject({
      platform: "Feefo",
      reviewCount: null,
    });
  });
  it("is not shown without its source, or outside 1 to 5", () => {
    for (const change of [
      // The Trustpilot scores of 09/11/2026 were not the provider's statement.
      { is_provider_stated: false },
      { source: null },
      { source: "elsewhere" },
      { source_url: null },
      { listing_url: null },
      // A listing on another platform, and a link that hides where it leads.
      { listing_url: LISTING },
      { listing_url: "https://share.google/abc" },
      { rating: null },
      { rating: 0.5 },
      { rating: 5.5 },
    ])
      expect(live(change), JSON.stringify(change)).toEqual([]);
  });
});

describe("providerPageDescription", () => {
  it("fits a search result, carries no rating and promises nothing", () => {
    for (const name of Object.values(PROVIDER_NAMES)) {
      const text = providerPageDescription(name);
      expect(text.length, name).toBeLessThanOrEqual(160);
      expect(text).not.toMatch(/rated|review|out of 5|[0-9]/i);
      // No promise about what a provider holds: the record decides that.
      expect(text).not.toMatch(/accredit|UKAS|CQC/i);
      // The site holds no reviews of its own, so the title promises none.
      expect(providerPageTitle(name)).toBe(`${name} tests and prices`);
    }
  });
});
