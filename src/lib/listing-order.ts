/**
 * Every sort option and default order the public lists use. The sort controls
 * and /how-we-rank both read this file, so the page can only name an option
 * or a default that exists.
 */
interface SortOption<Value extends string> {
  readonly value: Value;
  readonly label: string;
}

const options = <const Value extends string>(
  list: readonly SortOption<Value>[],
) => list;

/** Category pages, all tests, home kits and most popular tests. */
export const CATEGORY_SORTS = options([
  { value: "popular", label: "Most popular" },
  { value: "price-asc", label: "Price: Low → High" },
  { value: "price-desc", label: "Price: High → Low" },
  { value: "biomarkers", label: "Most biomarkers" },
  { value: "turnaround", label: "Fastest results" },
]);
export const DEFAULT_CATEGORY_SORT = "popular";

/** Category pages that group the same test from several providers. */
export const GROUPED_SORTS = options([
  { value: "name", label: "Test Type" },
  { value: "providers", label: "Providers" },
  { value: "lowestPrice", label: "Price Range" },
  { value: "biomarkers", label: "Biomarkers" },
]);
export type GroupedSort = (typeof GROUPED_SORTS)[number]["value"];
/** Most providers first. */
export const DEFAULT_GROUPED_SORT: GroupedSort = "providers";

/**
 * A category on /compare: the lowest price first. The page has no sort
 * control. A search there comes best match first, as on the search page
 * (useCompareTestsData.ts).
 */
export const COMPARE_SORT = "price-asc";

/** The side-by-side table on /compare/results. */
export const TABLE_SORTS = options([
  { value: "cost", label: "Lowest price" },
  { value: "biomarkers", label: "Biomarkers" },
  { value: "speed", label: "Fastest results" },
  { value: "sample", label: "Sample method" },
]);
export type TableSort = (typeof TABLE_SORTS)[number]["value"];
export const DEFAULT_TABLE_SORT: TableSort = "cost";

/** The search page. "Best match" is the order of search-match.ts. */
export const SEARCH_SORTS = options([
  { value: "relevance", label: "Best match" },
  { value: "price-low", label: "Price: low to high" },
  { value: "price-high", label: "Price: high to low" },
]);
export type SearchSort = (typeof SEARCH_SORTS)[number]["value"];
export const DEFAULT_SEARCH_SORT: SearchSort = "relevance";

/** The Medichecks men's health page. */
export const MEDICHECKS_SORTS = options([
  { value: "most-biomarkers", label: "Most biomarkers" },
  { value: "name-asc", label: "Alphabetically, A-Z" },
  { value: "name-desc", label: "Alphabetically, Z-A" },
  { value: "price-asc", label: "Price, low to high" },
  { value: "price-desc", label: "Price, high to low" },
]);
export type MedichecksSort = (typeof MEDICHECKS_SORTS)[number]["value"];
export const DEFAULT_MEDICHECKS_SORT: MedichecksSort = "most-biomarkers";

/**
 * The providers whose own best-seller list sets the "Most popular" label, and
 * how many tests each can have. Must match POPULAR_SOURCES and
 * MAX_POPULAR_PER_PROVIDER in
 * supabase/functions/_shared/scrape/popular-lists.ts (parity test).
 */
export const BEST_SELLER_PROVIDERS = [
  { id: "medichecks", name: "Medichecks" },
  { id: "goodbody-clinic", name: "Goodbody Clinic" },
  { id: "lola-health", name: "Lola Health" },
] as const;
export const BEST_SELLERS_PER_PROVIDER = 5;

export const labelOf = <Value extends string>(
  list: readonly SortOption<Value>[],
  value: Value,
): string => list.find((option) => option.value === value)?.label ?? value;
