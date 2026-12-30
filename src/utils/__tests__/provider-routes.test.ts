import { describe, expect, it } from "vitest";
import { detailedProviders } from "@/data/compare/detailedProviders";
import { PROVIDER_NAMES } from "@/constants/provider-names";
import { getProviderName, normalizeProviderId } from "@/constants/providers";
import {
  getProviderProfileRoute,
  getTestDetailUrl,
  normalizeProviderFromName,
} from "../providerRoutes";

const providerIds = [
  "medichecks",
  "randox",
  "goodbody-clinic",
  "lola-health",
  "london-medical-laboratory",
  "london-health-company",
  "clinilabs",
  "medical-diagnosis",
];

describe("Provider navigation", () => {
  it("displays EDGE while retaining the stable catalogue ID", () => {
    expect(getProviderName("sports-blood-tests")).toBe("EDGE");
    expect(normalizeProviderId("EDGE")).toBe("sports-blood-tests");
    expect(normalizeProviderFromName("EDGE")).toBe("sports-blood-tests");
  });
  it.each([
    ["London Health Company", "london-health-company"],
    ["London Medical Laboratory", "london-medical-laboratory"],
    ["Medical Diagnosis", "medical-diagnosis"],
    ["Clinilabs", "clinilabs"],
  ])("keeps %s test links with the correct provider", (name, id) => {
    expect(normalizeProviderFromName(name)).toBe(id);
  });
  it.each(providerIds)(
    "links %s to its registered profile and test route",
    (id) => {
      expect(getProviderProfileRoute(id)).toBe(`/provider/${id}`);
      expect(
        detailedProviders.find((provider) => provider.id === id),
      ).toBeDefined();
      expect(getTestDetailUrl(id, "test-id")).toBe(
        `/provider/${id}/tests/test-id`,
      );
    },
  );

  it("builds the canonical test address for every listed provider and alias", () => {
    for (const id of Object.keys(PROVIDER_NAMES))
      expect(getTestDetailUrl(id, "abc"), id).toBe(
        `/provider/${normalizeProviderId(id)}/tests/abc`,
      );
    // EDGE's old prefix was not a route at all.
    expect(getTestDetailUrl("sports-blood-tests", "12b3a589")).toBe(
      "/provider/sports-blood-tests/tests/12b3a589",
    );
    expect(getTestDetailUrl("goodbody", "x")).toBe(
      "/provider/goodbody-clinic/tests/x",
    );
    expect(getTestDetailUrl("randox-health", "x")).toBe(
      "/provider/randox/tests/x",
    );
    // An id is used as given; a slug with a space or a slash cannot break out.
    expect(getTestDetailUrl("medichecks", "a b/c")).toBe(
      "/provider/medichecks/tests/a%20b%2Fc",
    );
  });

  it("routes both Randox IDs to the working Randox profile", () => {
    expect(getProviderProfileRoute("randox")).toBe("/provider/randox");
    expect(getProviderProfileRoute("randox-health")).toBe("/provider/randox");
    expect(normalizeProviderId("randox-health")).toBe("randox");
  });

  it("retains Goodbody alias compatibility", () => {
    expect(getProviderProfileRoute("goodbody")).toBe(
      "/provider/goodbody-clinic",
    );
    expect(normalizeProviderId("goodbody")).toBe("goodbody-clinic");
  });

  it("normalises case and whitespace before building profile links", () => {
    expect(getProviderProfileRoute(" Randox Health ")).toBe("/provider/randox");
  });
});
