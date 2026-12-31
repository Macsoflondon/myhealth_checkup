/**
 * The words for a test's category. The database holds them in
 * `category_pages` and keeps `provider_tests.category` equal to the label of
 * the test's page. The view and the compare list carry the page's slug, so
 * the same labels are here by slug. `category-label.test.ts` holds this list
 * equal to the table.
 */
const LABEL_BY_SLUG: Readonly<Record<string, string>> = {
  "womens-health": "Women's Health",
  "mens-health": "Men's Health",
  fertility: "Fertility",
  "sexual-health": "Sexual Health",
  thyroid: "Thyroid",
  hormones: "Hormones",
  heart: "Heart Health",
  diabetes: "Diabetes",
  vitamins: "Vitamins & Minerals",
  gut: "Gut Health",
  liver: "Liver Function",
  "kidney-health": "Kidney Function",
  "allergy-testing": "Allergy",
  "cancer-screening": "Cancer Screening",
  "sports-performance": "Sports & Fitness",
  "genetic-testing": "Genetic Testing",
  "general-health": "General Health",
};

/** The view's own name for a page (`viewCategory` in constants/categories). */
const VIEW_SLUGS: Readonly<Record<string, string>> = { "gut-health": "gut" };

export const CATEGORY_LABELS = LABEL_BY_SLUG;

/**
 * The label of a category, from its label or its slug. Null when there is
 * none, or for a slug the table does not hold: nothing gets a label by default.
 */
export function categoryLabel(category?: string | null): string | null {
  const value = category?.trim();
  if (!value) return null;
  const known = LABEL_BY_SLUG[VIEW_SLUGS[value] ?? value];
  if (known) return known;
  return /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(value) ? null : value;
}
