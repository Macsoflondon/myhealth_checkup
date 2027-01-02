import { mergeViewPricing, toViewPricing } from "@/lib/viewPricing";
import type { CollectionFeeRule } from "@/lib/collection-routes";

/**
 * Listed rows that are hard to word: missing values, a count with a word
 * before it, units other than biomarkers, sold out, a fee that varies. Every
 * surface that shows a test is rendered with these, so all of them can be
 * held to the same words.
 */
const BASE = {
  id: "00000000-0000-4000-8000-000000000000",
  provider_id: "clinilabs",
  test_name: "Plain Test",
  category: "General Health",
  canonical_category: "general-health",
  description: null as string | null,
  price: 50 as number | null,
  is_addon: false as boolean | null,
  biomarker_count: null as number | null,
  biomarker_count_qualifier: null as string | null,
  measurement_type: "biomarkers" as string | null,
  food_count: null as number | null,
  panel_label: null as string | null,
  biomarkers_list: null as string[] | null,
  sample_type: null as string | null,
  sample_type_raw: null as string | null,
  collection_method: null as string | null,
  home_kit_available: null as boolean | null,
  clinic_visit_available: null as boolean | null,
  turnaround_days_text: null as string | null,
  url: "https://www.clinilabs.co.uk/products/plain-test" as string | null,
  url_verified: true as boolean | null,
  in_stock: null as boolean | null,
  image_url: null as string | null,
  is_popular: null as boolean | null,
  popularity_rank: null as number | null,
  source_section_label: null as string | null,
};
export type HardRow = typeof BASE;

const RULES: CollectionFeeRule[] = [
  {
    provider_id: "clinilabs",
    route: "any",
    fee_type: "varies",
    fee_amount: null,
  },
];

let next = 1;
/** One listed row with its prices merged, as every surface receives it. */
export function listedRow(over: Partial<HardRow> = {}) {
  const row = {
    ...BASE,
    id: `00000000-0000-4000-8000-${String(next++).padStart(12, "0")}`,
    ...over,
  };
  return mergeViewPricing(row, toViewPricing(row, undefined, RULES));
}
export type ListedRow = ReturnType<typeof listedRow>;

export const LONG_NAME =
  `${"Advanced Früh™ & Co panel — men | women ".repeat(5)}`
    .slice(0, 199)
    .concat("!");

const names = (n: number) =>
  Array.from({ length: n }, (_, i) => `Name ${i + 1}`);

const PANEL_OF_FIVE = [
  "Full Blood Count (FBC)",
  "Ferritin",
  "Iron",
  "Vitamin B12",
  "Folate",
];

export const HARD_ROWS = {
  empty: listedRow({ price: null, url: null, url_verified: null }),
  zeroPrice: listedRow({ price: 0, biomarker_count: 0 }),
  upTo: listedRow({
    biomarker_count: 150,
    biomarker_count_qualifier: "up to",
    biomarkers_list: names(3),
  }),
  foods: listedRow({ measurement_type: "foods_and_drinks", food_count: 200 }),
  cancers: listedRow({
    category: "Cancer Screening",
    measurement_type: "cancers",
    biomarker_count: 18,
    biomarkers_list: names(18),
  }),
  conditions: listedRow({
    category: "Fertility",
    measurement_type: "conditions",
    biomarker_count: 3,
    biomarkers_list: ["Down", "Edwards", "Patau"],
  }),
  allergens: listedRow({
    category: "Allergy",
    measurement_type: "allergens",
    biomarker_count: 295,
    biomarkers_list: names(24),
  }),
  /** Total IgE is a biomarker, not an allergen, though it is under Allergy. */
  allergyMarker: listedRow({
    category: "Allergy",
    biomarker_count: 1,
    biomarkers_list: ["Total IgE"],
  }),
  /** Medical Diagnosis, 31/12/2026: a list that names a panel. */
  panelOfFive: listedRow({
    biomarker_count: 5,
    biomarkers_list: PANEL_OF_FIVE,
    panel_label: "5 tests listed, including 1 panel",
  }),
  panelNames: listedRow({
    biomarker_count: 2,
    biomarkers_list: ["Full Blood Count (FBC) + Differential", "ESR"],
    panel_label: "Full Blood Count (FBC) + Differential + ESR",
  }),
  /** The same rows as a card holds them before the names load. */
  panelOfFiveUnread: listedRow({
    biomarker_count: 5,
    panel_label: "5 tests listed, including 1 panel",
  }),
  panelNamesUnread: listedRow({
    biomarker_count: 2,
    panel_label: "Full Blood Count (FBC) + Differential + ESR",
  }),
  longName: listedRow({ test_name: LONG_NAME, biomarker_count: 5 }),
};

/** The one set of words for what each row measures. Null: nothing is stated. */
export const MEASURED: Record<keyof typeof HARD_ROWS, string | null> = {
  empty: null,
  zeroPrice: null,
  upTo: "Up to 150 biomarkers",
  foods: "200 foods and drinks",
  cancers: "18 cancer types",
  conditions: "3 conditions",
  allergens: "295 allergens",
  allergyMarker: "1 biomarker",
  panelOfFive: "5 tests listed, including 1 panel",
  panelNames: "Full Blood Count (FBC) + Differential + ESR",
  panelOfFiveUnread: "5 tests listed, including 1 panel",
  panelNamesUnread: "Full Blood Count (FBC) + Differential + ESR",
  longName: "5 biomarkers",
};
