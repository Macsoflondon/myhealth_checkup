import { describe, expect, it } from "vitest";
import {
  PROVIDER_WEBSITES,
  getAllProviders,
  getProviderWebsite,
} from "@/constants/providers";
import { PROVIDERS } from "@/components/sections/FeaturedProvidersGlass";
import { buildProviderWebsiteUrl, toHttpsUrl } from "@/utils/urlTracking";

/**
 * provider_metadata.website_url as production held it on 31/12/2026: the
 * record the typed addresses are held against.
 */
const RECORDED_WEBSITES: Record<string, string> = {
  clinilabs: "https://www.clinilabs.co.uk",
  "goodbody-clinic": "https://goodbodyclinic.com",
  "lola-health": "https://lolahealth.com",
  "london-health-company": "https://londonhealthcompany.co.uk",
  "london-medical-laboratory": "https://www.londonmedicallaboratory.com",
  "medical-diagnosis": "https://www.medical-diagnosis.co.uk",
  medichecks: "https://www.medichecks.com",
  randox: "https://randoxhealth.com",
  "sports-blood-tests": "https://www.sportsbloodtests.co.uk",
};
/** Which site an address opens. "www." and a country page are the same site. */
const site = (url: string) => new URL(url).hostname.replace(/^www\./, "");

describe("provider website single source of truth", () => {
  it.each(Object.entries(PROVIDER_WEBSITES))(
    "%s has a non-empty https URL",
    (_id, url) => {
      expect(url.trim()).not.toBe("");
      expect(new URL(url).protocol).toBe("https:");
    },
  );

  it("every listed provider's page links to the website on its record", () => {
    // The provider page reads its website link from getAllProviders().
    const typed = getAllProviders().map((p) => [p.id, site(p.website)]);
    const recorded = Object.entries(RECORDED_WEBSITES).map(([id, url]) => [
      id,
      site(url),
    ]);
    expect(typed.sort()).toEqual(recorded.sort());
  });

  it.each(PROVIDERS.map((p) => p.id))(
    "Glass Visit site href for %s is valid",
    (id) => {
      const website = getProviderWebsite(id);
      expect(website).not.toBe("");
      const href = buildProviderWebsiteUrl(toHttpsUrl(website), id);
      expect(href).not.toContain("https://https");
      expect(new URL(href).protocol).toBe("https:");
    },
  );
});
