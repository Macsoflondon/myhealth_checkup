import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { UnifiedTestCard } from "@/components/cards/UnifiedTestCard";
import {
  UniversalTestCard,
  type UniversalTestData,
} from "@/components/cards/UniversalTestCard";
import type { ProviderTestCardData } from "@/components/providers/ProviderTestCard";
import { BiomarkerChipList } from "@/components/tests/BiomarkerChipList";
import { mapHeroRows } from "@/hooks/queries/useHeroPopularTests";
import { mapProviderTestRow } from "@/lib/categoryTestMapper";
import { resolveTestCardImage } from "@/lib/resolve-test-card-image";
import { describeSampleType, homeKitSampleLabel } from "@/lib/sampleType";
import { toUnifiedCardProps } from "@/lib/unifiedCardAdapter";
import {
  fromCategoryTestItem,
  fromLegacyUnified,
  fromSearchRow,
} from "@/lib/universalTestAdapter";
import { TestProviders } from "@/test/test-providers";

/**
 * What a listing does not state travels to the card as null, and the card
 * words it once. A default written on the way ("Health", "Not stated" as a
 * sample type, £0, "Home kit") reads as a fact of the test.
 */
afterEach(cleanup);

const bare: ProviderTestCardData = {
  id: "bare",
  provider_id: "medichecks",
  test_name: "Bare Test",
  collection_routes: null,
};
const INVENTED =
  /not stated|home ?kit|^health$|general wellness|comprehensive/i;
const strings = (value: object) =>
  Object.values(value).filter((v): v is string => typeof v === "string");

describe("a test with nothing stated", () => {
  it("passes the provider page's adapters without a default", () => {
    const props = toUnifiedCardProps(bare, { provider: "Medichecks" });
    expect(props).toMatchObject({
      category: null,
      biomarkers: null,
      results: null,
      collection: null,
      price: null,
    });
    const card = fromLegacyUnified(props);
    expect(card).toMatchObject({
      category: null,
      turnaround_days_text: null,
      sample_type: null,
      biomarker_count: null,
      price: null,
    });
    expect(strings(card).filter((s) => INVENTED.test(s))).toEqual([]);
  });

  it("passes the category page's adapters without a default", () => {
    const item = mapProviderTestRow(
      {
        id: "bare",
        provider_id: "medichecks",
        test_name: "Bare Test",
        description: null,
        price: null,
        url: null,
        image_url: null,
        biomarker_count: null,
        biomarkers_list: null,
        turnaround_days_text: null,
        is_popular: null,
        popularity_rank: null,
        sample_type: null,
        home_kit_available: null,
        clinic_visit_available: null,
        collection_routes: [],
        category: null,
        source_section_label: null,
        canonical_category: null,
      },
      "",
    );
    expect(item).toMatchObject({
      category: null,
      priceNum: null,
      biomarkerCount: null,
      turnaround: null,
      desc: null,
      collection: null,
    });
    const card = fromCategoryTestItem(item);
    expect(strings(card).filter((s) => INVENTED.test(s))).toEqual([]);
  });

  it("is worded once, by the card", () => {
    const { container } = render(
      <UniversalTestCard
        test={fromLegacyUnified(
          toUnifiedCardProps(bare, { provider: "Medichecks" }),
        )}
      />,
      { wrapper: TestProviders },
    );
    const text = container.textContent ?? "";
    expect(text).toContain("Price not stated");
    expect(text).not.toContain("a not stated sample");
    expect(text).not.toContain("£0");
    expect(text).not.toContain("0 biomarkers");
  });
});

describe("search rows", () => {
  it("carry what the count measures, and no answer the row does not give", () => {
    const card = fromSearchRow({
      id: "1",
      provider_id: "goodbody-clinic",
      test_name: "TruCheck",
      category: "Cancer Screening",
      canonical_category: "cancer-screening",
      description: null,
      biomarkers_list: null,
      biomarker_count: 70,
      price: 10,
      url: null,
      url_verified: null,
      image_url: null,
      measurement_type: "cancers",
      sample_type: null,
      turnaround_days_text: null,
      home_kit_available: null,
      clinic_visit_available: null,
      is_addon: null,
      collection_routes: [],
    });
    expect(card.measurement_type).toBe("cancers");
    expect(card.home_kit_available).toBeNull();
    const { container } = render(<UniversalTestCard test={card} />, {
      wrapper: TestProviders,
    });
    expect(container.textContent).toContain("70 cancer types");
  });
});

describe("home page rows", () => {
  it("leave out a row with no name instead of naming it", () => {
    const row = { price: 1, collection_routes: [] };
    expect(
      mapHeroRows([
        { ...row, id: "a", test_name: null },
        { ...row, id: "b", test_name: "Ferritin" },
      ]).map((test) => test.testName),
    ).toEqual(["Ferritin"]);
  });
});

describe("a capillary sample", () => {
  const capillary = (sample_type: string, collection_method?: string) => {
    cleanup();
    const test: UniversalTestData = {
      id: "c",
      provider_id: "clinilabs",
      test_name: "Capillary Test",
      collection_routes: null,
      sample_type,
      collection_method,
    };
    return (
      render(<UniversalTestCard test={test} />, { wrapper: TestProviders })
        .container.textContent ?? ""
    );
  };

  it("is a QuickDraw device only when the listing says so", () => {
    expect(capillary("capillary")).not.toContain("QuickDraw");
    expect(capillary("Capillary blood (Tasso)")).not.toContain("QuickDraw");
    expect(capillary("capillary")).toContain("Capillary blood sample");
    expect(
      capillary("capillary", "Capillary blood (QuickDraw upper-arm device)"),
    ).toContain("QuickDraw");
    expect(describeSampleType("Capillary blood").label).toBe(
      "Capillary blood sample",
    );
    expect(homeKitSampleLabel("Capillary blood")).toBe("capillary blood");
  });
});

describe("a test with no markers recorded", () => {
  it("states our gap, not the provider's", () => {
    const { container } = render(<BiomarkerChipList biomarkers={[]} />);
    expect(container.textContent).toContain(
      "We have no list of biomarkers recorded for this test.",
    );
    expect(container.textContent).not.toMatch(/not published/i);
  });
});

describe("the provider page and the stored name", () => {
  it("finds the audited product picture and names the tray entry", () => {
    // The eleven audited Medichecks pictures are keyed on the stored name.
    const name = "Ultimate Performance Blood Test";
    const props = toUnifiedCardProps(
      { ...bare, test_name: name },
      { provider: "Medichecks" },
    );
    const card = fromLegacyUnified(props);
    expect(card.test_name).toBe(name);
    expect(props.headline).toBe("Ultimate Performance");
    const picture = (testName: string) =>
      resolveTestCardImage({ providerId: "medichecks", testName });
    expect(picture(card.test_name)).not.toBeNull();
    expect(picture(card.test_name)).toBe(picture(name));
    render(<UnifiedTestCard {...props} />, { wrapper: TestProviders });
    expect(
      screen.getByRole("link", { name: `View details of ${name}` }),
    ).toBeTruthy();
  });

  it("is kept whole when it holds a dash or a bar", () => {
    for (const name of [
      "Anti-M\u00fcllerian Hormone (AMH) Blood Test",
      "TruCheck\u2122 - Early Cancer Screening Blood Test",
      "Full Body \u2014 60 Biomarkers | Book Online today",
    ]) {
      const props = toUnifiedCardProps(
        { ...bare, test_name: name },
        { provider: "Medichecks" },
      );
      expect(fromLegacyUnified(props).test_name).toBe(name);
      expect(props.headline?.length).toBeGreaterThan(8);
    }
  });
});
