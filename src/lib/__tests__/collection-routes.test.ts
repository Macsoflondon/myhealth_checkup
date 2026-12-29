import { describe, expect, it } from "vitest";
import {
  collectionRoutes,
  otherRoutes,
  priceHeadline,
  routeNote,
  routePriceText,
  routeSummary,
  wholePrice,
  type CollectionFeeRule,
  type RouteOffer,
  type RouteSource,
} from "@/lib/collection-routes";
import { describeSampleType } from "@/lib/sampleType";
import { toFeeRule, toViewPricing } from "@/lib/viewPricing";
import { newListing } from "../../../supabase/functions/_shared/scrape/listing-row";
import { STORES } from "../../../supabase/functions/_shared/scrape/store-products";
import fixture from "./fixtures/collection-routes.json";

/**
 * Real tests from every provider. The SQL behind the public listing is held to
 * the same file by scripts/sql-tests/run-collection-routes.sh.
 */
const rules = fixture.rules.flatMap((rule) => toFeeRule(rule) ?? []);
const tests = fixture.tests.map((test) => {
  const viewRow = {
    ...test.view,
    id: test.before.id,
    provider_id: test.before.provider_id,
    price: test.before.price,
    is_addon: test.corrected.is_addon,
    sample_type_raw: test.corrected.sample_type,
    home_kit_available: test.corrected.home_kit_available,
    clinic_visit_available: test.corrected.clinic_visit_available,
  };
  return {
    name: `${test.before.provider_id}: ${test.before.test_name}`,
    providerPrices: test.provider_prices as Record<string, number | null>,
    view: test.view,
    isAddon: test.corrected.is_addon,
    pricing: toViewPricing(viewRow, test.corrected, rules),
  };
});
const named = tests.map((test) => [test.name, test] as const);
const byName = (part: string) => {
  const hit = tests.find((test) => test.name.includes(part));
  if (!hit) throw new Error(`no real test named ${part}`);
  return { ...hit.pricing, is_addon: hit.isAddon };
};

describe("every route of a real test", () => {
  it.each(named)("%s: shows what the provider charges", (_name, test) => {
    const shown = Object.fromEntries(
      test.pricing.collection_routes.map((offer) => [offer.route, offer.total]),
    );
    expect(shown).toEqual(test.providerPrices);
  });

  it.each(named)(
    "%s: leads with the price the listing holds",
    (_name, test) => {
      const headline = priceHeadline({
        ...test.pricing,
        is_addon: test.isAddon,
      });
      expect(headline.amount).toBe(test.view.total_expected_cost);
      expect(headline.label).not.toBe("Collection not stated");
    },
  );

  it.each(named)("%s: never shows a route at £0 or free", (_name, test) => {
    const words = test.pricing.collection_routes.flatMap((offer) => [
      offer.label,
      routePriceText(offer),
      routeNote(offer, test.pricing.price ?? 0) ?? "",
    ]);
    for (const text of words) expect(text).not.toMatch(/£0\b|\bfree\b/i);
  });

  it("covers every route, and every way a fee can be stated", () => {
    const offers = tests.flatMap((test) => test.pricing.collection_routes);
    expect(new Set(offers.map((offer) => offer.route)).size).toBe(4);
    expect([...new Set(offers.map((offer) => offer.cost))].sort()).toEqual([
      "added",
      "from",
      "included",
      "not_included",
      "not_stated",
    ]);
    expect(
      new Set(fixture.tests.map((test) => test.before.provider_id)).size,
    ).toBe(9);
  });
});

describe("what a price says", () => {
  const say = (part: string) => {
    const test = byName(part);
    const { text, label, note } = priceHeadline(test);
    return {
      headline: `${text} ${label}`,
      note,
      others: otherRoutes(test).map(
        (offer) => `${routePriceText(offer)} ${offer.label}`,
      ),
    };
  };

  it("names a home kit and prices the clinic and nurse beside it", () => {
    expect(say("Thyroid & Hormonal Function")).toEqual({
      headline: "£119.00 At-home finger-prick kit",
      note: null,
      others: ["£154.00 Clinic blood draw", "£164.00 Nurse home visit"],
    });
  });

  it("says when the price leaves out the blood draw", () => {
    expect(say("Core Health 45")).toEqual({
      headline: "£125.00 Arrange your own blood draw",
      note: "Blood draw not included",
      others: ["£160.00 Clinic blood draw", "£170.00 Nurse home visit"],
    });
  });

  it("adds a clinic visit nobody can avoid", () => {
    expect(say("medichecks: Calcium Blood Test")).toEqual({
      headline: "£94.00 Clinic blood draw",
      note: "£59 test + £35 clinic visit",
      others: [],
    });
  });

  it("does not call a urine sample a blood draw", () => {
    expect(say("Chlamydia and Gonorrhoea Urine Test").headline).toBe(
      "£94.00 Clinic visit",
    );
  });

  it("keeps 'from' on a lowest fee", () => {
    expect(say("clinilabs: Amylase")).toEqual({
      headline: "From £75.00 Clinic blood draw",
      note: "£45 test + clinic visit from £30",
      others: [],
    });
  });

  it("calls kit postage a kit fee, not a blood draw", () => {
    expect(say("Vitamin B12").note).toBe("£39 test + £3.99 home kit");
  });

  it("says a fee is not stated and shows the test price", () => {
    expect(say("Stool Culture / Bacteria PCR")).toEqual({
      headline: "£61.00 Clinic visit",
      note: "Collection fee not stated",
      others: [],
    });
  });

  it("says a price includes the blood draw", () => {
    expect(say("randox: AMH Test").note).toBe("Blood draw included");
  });

  it("gives an add-on no route and no fee of its own", () => {
    expect(say("lola-health: Albumin")).toMatchObject({
      note: null,
      others: [],
    });
    expect(say("lola-health: Albumin").headline).toMatch(
      /Add-on to a main test$/,
    );
  });

  it("lists every place the sample can be taken", () => {
    expect(routeSummary(byName("Core Health 45").collection_routes)).toBe(
      "Clinic, nurse home visit or your own blood draw",
    );
    expect(routeSummary([])).toBeNull();
  });
});

describe("rows that say little", () => {
  const rule = (
    route: CollectionFeeRule["route"],
    fee_type: CollectionFeeRule["fee_type"],
    fee_amount: number | null = null,
  ): CollectionFeeRule => ({ provider_id: "p", route, fee_type, fee_amount });
  const row = (over: Partial<RouteSource>): RouteSource => ({
    provider_id: "p",
    price: 50,
    sample_type: "venous",
    ...over,
  });
  const brief = (offers: RouteOffer[]) =>
    offers.map((offer) => [offer.route, offer.cost, offer.total]);

  it.each([null, 0])("a price of %s shows no fee as a price", (price) => {
    const offers = collectionRoutes(
      row({ price, clinic_visit_available: true }),
      [rule("clinic_only", "fixed", 35)],
    );
    expect(offers).toEqual([]);
    expect(priceHeadline({ price, collection_routes: offers })).toMatchObject({
      amount: null,
      text: "Price not stated",
    });
    expect(otherRoutes({ price, collection_routes: offers })).toEqual([]);
  });

  it("a row with no route shows its price and says collection is not stated", () => {
    expect(
      priceHeadline({
        price: 40,
        collection_routes: collectionRoutes(row({ price: 40 }), []),
      }),
    ).toMatchObject({
      text: "£40.00",
      label: "Collection not stated",
      note: "Collection fee not stated",
    });
    expect(priceHeadline({ price: 40, collection_routes: null }).label).toBe(
      "Collection not stated",
    );
  });

  it("a route with no rule and no fee of its own is not stated, never free", () => {
    expect(
      brief(collectionRoutes(row({ clinic_visit_available: true }), [])),
    ).toEqual([["clinic", "not_stated", null]]);
    expect(
      brief(
        collectionRoutes(
          row({ clinic_visit_available: true, clinic_phlebotomy_cost: 0 }),
          [],
        ),
      ),
    ).toEqual([["clinic", "not_stated", null]]);
  });

  it("a fee set test by test comes from the test's own row", () => {
    const varies = [
      rule("clinic_only", "varies"),
      rule("home_visit", "varies"),
    ];
    const offers = (clinic: number | null) =>
      brief(
        collectionRoutes(
          row({
            clinic_visit_available: true,
            clinic_phlebotomy_cost: clinic,
            home_phlebotomy_cost: 20,
          }),
          varies,
        ),
      );
    expect(offers(0)[0]).toEqual(["clinic", "included", 50]);
    expect(offers(40)[1]).toEqual(["clinic", "added", 90]);
    expect(offers(null)).toEqual([
      ["home_visit", "added", 70],
      ["clinic", "not_stated", null],
    ]);
  });

  it("never adds a blood-draw fee to another sample", () => {
    for (const sample of ["stool", "urine", "swab", "semen", "saliva", "other"])
      expect(
        brief(
          collectionRoutes(
            row({
              sample_type: sample,
              clinic_visit_available: true,
              home_phlebotomy_option: true,
              own_fee_type: "self_arranged",
            }),
            [rule("clinic_only", "fixed", 35), rule("home_visit", "fixed", 59)],
          ),
        ),
      ).toEqual([["clinic", "not_stated", null]]);
  });

  it("offers your own blood draw only where the provider does", () => {
    const own = [rule("own_draw", "none"), rule("clinic_only", "fixed", 35)];
    const routes = (over: Partial<RouteSource>) =>
      collectionRoutes(row({ clinic_visit_available: true, ...over }), own).map(
        (offer) => offer.route,
      );
    expect(routes({ home_phlebotomy_cost: 59 })).toContain("self_arranged");
    expect(routes({})).toEqual(["clinic"]);
    expect(
      routes({ home_phlebotomy_cost: 45, own_fee_type: "none" }),
    ).not.toContain("self_arranged");
  });

  it("puts the route that includes more first at the same price", () => {
    const offers = collectionRoutes(
      row({
        home_kit_available: true,
        clinic_visit_available: true,
        home_phlebotomy_cost: 59,
      }),
      [
        rule("home_kit", "none"),
        rule("clinic_only", "none"),
        rule("own_draw", "none"),
      ],
    );
    expect(offers.map((offer) => offer.route)).toEqual([
      "home_kit",
      "clinic",
      "self_arranged",
      "home_visit",
    ]);
  });

  it("adds a clinical review only when every buyer pays it", () => {
    const total = (type: string | null) =>
      collectionRoutes(
        row({
          clinic_visit_available: true,
          clinical_review_type: type,
          clinical_review_fee: 10,
        }),
        [rule("clinic_only", "fixed", 35)],
      )[0].total;
    expect([total("included"), total("optional"), total(null)]).toEqual([
      95, 85, 85,
    ]);
    const [reviewed] = collectionRoutes(
      row({
        clinic_visit_available: true,
        clinical_review_type: "included",
        clinical_review_fee: 10,
      }),
      [rule("clinic_only", "fixed", 35)],
    );
    expect(routeNote(reviewed, 50)).toBe(
      "£50 test + £35 clinic visit + £10 clinical review",
    );
  });

  it("ranks by the lowest price that covers taking the sample", () => {
    const test = byName("Core Health 45");
    expect(priceHeadline(test).amount).toBe(125);
    expect(wholePrice(test)).toBe(160);
    expect(wholePrice({ price: 40, collection_routes: null })).toBeNull();
    expect(
      wholePrice({ price: 40, is_addon: true, collection_routes: [] }),
    ).toBeNull();
  });
});

/** From the provider's feed, through the row the sync adds, to the card. */
describe("a new Clinilabs test", () => {
  const store = STORES["clinilabs"]!;
  const card = (title: string) => {
    const test = store.read(
      {
        title,
        handle: "new",
        product_type: "Single Marker",
        variants: [{ price: "60.00" }],
      },
      null,
    );
    const added: Record<string, unknown> = {
      ...newListing(
        "clinilabs",
        { ...test, name: test.title, price: test.price ?? 0 },
        {},
        "2026-12-29T00:00:00Z",
      ),
      ...store.newListingDefaults,
    };
    const sample = added["sample_type"] as string | null;
    return priceHeadline({
      price: 60,
      is_addon: false,
      collection_routes: collectionRoutes(
        {
          provider_id: "clinilabs",
          price: 60,
          sample_type: describeSampleType(sample).token,
          sample_type_raw: sample,
          home_kit_available: added["home_kit_available"] as boolean,
          clinic_visit_available: added["clinic_visit_available"] as boolean,
          clinic_phlebotomy_cost: added["clinic_phlebotomy_cost"] as null,
        },
        rules,
      ),
    });
  };

  it.each([
    "Urine Analysis and Culture Test",
    "Quantitative Faecal Immunochemical Test (qFIT)",
    "Salivary Cortisol Test",
    "Throat Swab Culture",
  ])("%s shows no blood-draw fee", (title) => {
    expect(card(title)).toMatchObject({
      amount: 60,
      text: "£60.00",
      label: "Clinic visit",
      note: "Collection fee not stated",
    });
  });

  it("a blood test still shows it", () => {
    expect(card("Amylase Blood Test")).toMatchObject({
      amount: 90,
      text: "From £90.00",
    });
  });
});
