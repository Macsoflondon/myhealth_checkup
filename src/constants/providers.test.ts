import { describe, expect, it } from "vitest";
import {
  getAllProviders,
  getProviderDetails,
  getProviderLogo,
  getProviderName,
  normalizeProviderId,
  providers,
} from "./providers";
import { HOMEPAGE_PROVIDER_IDS } from "@/lib/homepage-provider-selection";

describe("nine-provider roster", () => {
  it("includes exactly nine distinct providers in the directory and homepage roster", () => {
    expect(providers).toHaveLength(9);
    expect(new Set(providers.map((provider) => provider.id)).size).toBe(9);
    expect(
      getAllProviders()
        .map((provider) => provider.id)
        .sort(),
    ).toEqual([...HOMEPAGE_PROVIDER_IDS].sort());
  });

  it("resolves EDGE aliases to its configured identity without inventing accreditation", () => {
    expect(getProviderName("edge")).toBe("EDGE");
    expect(getProviderDetails("edge")?.id).toBe("sports-blood-tests");
    expect(getProviderDetails("edge")?.website).toBe(
      "https://www.sportsbloodtests.co.uk",
    );
    expect(getProviderLogo("edge")).not.toBe("/placeholder.svg");
  });

  it("holds identity only: no accreditation, description or other claim about a provider", () => {
    // Until 31/12/2026 eight entries carried a typed accreditation list
    // ("CQC", "UKAS", "ISO 15189") and a one-line description such as
    // "CQC-regulated laboratory services". The database record decides both.
    for (const provider of getAllProviders())
      expect(Object.keys(provider).sort()).toEqual([
        "id",
        "logo",
        "name",
        "website",
      ]);
  });
});

it("reads an address as a provider id only, never as a name every object has", () => {
  for (const id of ["constructor", "toString", "__proto__"])
    expect(normalizeProviderId(id)).toBe(id.toLowerCase());
  expect(normalizeProviderId("Randox Health")).toBe("randox");
});
