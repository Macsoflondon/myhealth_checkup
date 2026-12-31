import { describe, expect, it } from "vitest";
import { getProviderFallbackUrl } from "@/lib/booking-link-state";
import { getProviderConfig } from "@/constants/providerTestPageConfig";
import { getSupportedProviderIds } from "@/constants/providers";

describe("the link shown when a test's booking link cannot be used", () => {
  it("goes to the provider's own website for every provider with a test page", () => {
    const ids = getSupportedProviderIds().filter((id) => getProviderConfig(id));
    expect(ids.length).toBeGreaterThanOrEqual(9);
    for (const id of ids) {
      expect(getProviderFallbackUrl(id), id).toMatch(/^https:\/\/[a-z0-9.-]+/);
    }
  });

  it("is absent, never a dead link, for a provider we hold no website for", () => {
    expect(getProviderFallbackUrl("a-provider-nobody-listed")).toBeNull();
  });
});
