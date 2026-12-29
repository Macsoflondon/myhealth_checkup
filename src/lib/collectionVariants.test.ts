import { describe, expect, it } from "vitest";
import { baseTestId, homeKitFirst, testListings } from "./collectionVariants";
import type { RouteOffer } from "./collection-routes";

const offer = (route: RouteOffer["route"], total: number): RouteOffer => ({
  route,
  label: route,
  cost: "added",
  fee: 1,
  total,
});
const kit = offer("home_kit", 69);
const clinic = offer("clinic", 109);
const nurse = offer("home_visit", 129);

describe("testListings", () => {
  it("lists the kit and the blood draw apart when a test is sold both ways", () => {
    expect(testListings("psa", [kit, clinic, nurse])).toEqual([
      { listingId: "psa::home_kit", routes: [kit] },
      { listingId: "psa::blood_draw", routes: [clinic, nurse] },
    ]);
  });

  it("keeps one card when there is one kind of route, or none", () => {
    expect(testListings("fbc", [clinic, nurse])).toEqual([
      { listingId: "fbc", routes: [clinic, nurse] },
    ]);
    expect(testListings("kit", [kit])).toHaveLength(1);
    expect(testListings("none", [])).toEqual([
      { listingId: "none", routes: [] },
    ]);
  });

  it("gives every listing the real row id back", () => {
    for (const { listingId } of testListings("psa", [kit, clinic]))
      expect(baseTestId(listingId)).toBe("psa");
  });
});

describe("homeKitFirst", () => {
  it("leads with the kit even when another route costs less", () => {
    const cheap = offer("clinic", 20);
    expect(homeKitFirst([cheap, kit, nurse])).toEqual([kit, cheap, nurse]);
  });
});
