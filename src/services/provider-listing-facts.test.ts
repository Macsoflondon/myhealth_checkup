import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: db.from },
}));

import {
  fetchProviderListingFacts,
  providerListingLines,
  summariseProviderListing,
} from "./provider-listing-facts";

/**
 * The provider page used to print a typed line per provider: "300+ blood
 * tests available" for Medichecks (192 listed), "35+ venous blood tests" for
 * Goodbody Clinic (67 listed), clinics across London for London Health
 * Company (28 of 28 listed tests are home kits). Every figure is now counted
 * from the listing.
 */
describe("a provider's range and sample options, counted from its listed tests", () => {
  const rows = [
    {
      is_addon: false,
      home_kit_available: true,
      clinic_visit_available: true,
      location_options: ["home_kit", "clinic_visit", "home_visit"],
    },
    {
      is_addon: null,
      home_kit_available: true,
      clinic_visit_available: false,
      location_options: ["home_kit"],
    },
    {
      is_addon: false,
      home_kit_available: null,
      clinic_visit_available: null,
      location_options: null,
    },
    {
      is_addon: true,
      home_kit_available: true,
      clinic_visit_available: true,
      location_options: ["home_kit", "clinic_visit"],
    },
  ];

  it("counts tests apart from add-ons, and each way to give a sample among the tests", () => {
    expect(summariseProviderListing(rows)).toEqual({
      tests: 3,
      addOns: 1,
      homeKit: 2,
      clinicVisit: 1,
      nurseVisit: 1,
    });
  });

  it("counts an empty flag for nothing", () => {
    expect(
      summariseProviderListing([
        {
          is_addon: false,
          home_kit_available: null,
          clinic_visit_available: undefined,
        },
      ]),
    ).toEqual({
      tests: 1,
      addOns: 0,
      homeKit: 0,
      clinicVisit: 0,
      nurseVisit: 0,
    });
  });

  it("words the lines from the counts, and leaves out a way no test offers", () => {
    expect(
      providerListingLines({
        tests: 28,
        addOns: 0,
        homeKit: 28,
        clinicVisit: 0,
        nurseVisit: 0,
      }),
    ).toEqual({ range: "28 tests", collection: ["Home kit: 28 of 28 tests"] });
    expect(
      providerListingLines({
        tests: 16,
        addOns: 79,
        homeKit: 6,
        clinicVisit: 16,
        nurseVisit: 16,
      }),
    ).toEqual({
      range: "16 tests and 79 add-ons",
      collection: [
        "Home kit: 6 of 16 tests",
        "Clinic visit: 16 of 16 tests",
        "Nurse visit at home: 16 of 16 tests",
      ],
    });
    expect(
      providerListingLines({
        tests: 1,
        addOns: 1,
        homeKit: 1,
        clinicVisit: 0,
        nurseVisit: 0,
      }),
    ).toEqual({
      range: "1 test and 1 add-on",
      collection: ["Home kit: 1 of 1 test"],
    });
  });

  it("gives no lines for a provider with nothing listed or when the read failed", () => {
    expect(
      providerListingLines({
        tests: 0,
        addOns: 0,
        homeKit: 0,
        clinicVisit: 0,
        nurseVisit: 0,
      }),
    ).toBeNull();
    expect(providerListingLines(null)).toBeNull();
    expect(providerListingLines(undefined)).toBeNull();
  });
});

describe("fetchProviderListingFacts", () => {
  beforeEach(() => {
    db.from.mockReset();
  });

  it("reads the listing for the provider, by its listed id", async () => {
    const stub = queryStub(() => ({
      data: [{ is_addon: false, home_kit_available: true }],
      error: null,
    }));
    db.from.mockImplementation(stub.from);
    expect(await fetchProviderListingFacts("randox-health")).toMatchObject({
      tests: 1,
      homeKit: 1,
    });
    expect(stub.callsOn("unified_provider_tests")).toContainEqual([
      "eq",
      ["provider_id", "randox"],
    ]);
  });

  it("throws when the read fails, so the page shows no figure", async () => {
    db.from.mockImplementation(
      queryStub(() => ({ data: null, error: { message: "down" } })).from,
    );
    await expect(fetchProviderListingFacts("medichecks")).rejects.toBeTruthy();
  });
});
