/**
 * Decides what the Test upload tab may do with each test in its built-in list.
 * It can only add a test the catalogue does not have. It never changes a row
 * that exists: the price sync keeps prices, links and descriptions, and a
 * retired test stays retired.
 */
import { londonLaboratoryTests } from "@/data/londonLaboratoryTests";
import { medichecksTests } from "@/data/medichecksTests";
import { verifiedProviderUrl } from "@/lib/affiliate/click-redirect";

export interface BundledTest {
  id: string;
  providerId: string;
  name: string;
  price: number;
  url: string;
  category: string;
}

/**
 * The list kept in the code. Its descriptions and biomarker counts are left
 * out: a description is always the provider's own words, and every Medichecks
 * entry carries the same made-up count.
 */
export const BUNDLED_TESTS: readonly BundledTest[] = [
  ...medichecksTests.map((test) => ({ ...test, providerId: "medichecks" })),
  ...londonLaboratoryTests.map((test) => ({
    ...test,
    providerId: "london-medical-laboratory",
  })),
].map(({ id, providerId, name, price, url, category }) => ({
  id,
  providerId,
  name,
  price,
  url,
  category,
}));

export interface UploadCatalogueRow {
  id: string;
  provider_id: string;
  test_name: string;
  url: string | null;
  price: number | null;
  is_active: boolean;
}

export interface UploadExclusion {
  provider_id: string;
  product_path: string;
  reason: string;
}

export interface UploadPlanInput {
  tests: readonly BundledTest[];
  /** Every row the list's providers have, retired ones included. */
  catalogue: readonly UploadCatalogueRow[];
  exclusions: readonly UploadExclusion[];
  /** provider_tests ids a person retired, from product_change_log. */
  retiredByHand: ReadonlySet<string>;
}

export interface UploadPlanRow extends BundledTest {
  state: "listed" | "new" | "refused";
  /** Why the test can or cannot be added, as shown on the tab. */
  reason: string;
  /** Today's price when the test is listed. */
  livePrice: number | null;
}

/** Where each provider keeps its product pages. Any other link is refused. */
const PRODUCT_PAGE: Readonly<Record<string, RegExp>> = {
  medichecks: /^\/products\/[^/]+\/?$/i,
  "london-medical-laboratory": /^\/product\/[^/]+\/?$/i,
};

/** Path of a product address, or null for a homepage or an unreadable link. */
function addressKey(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).pathname.toLowerCase().replace(/\/+$/, "") || null;
  } catch {
    return null;
  }
}

const nameKey = (name: string): string =>
  name.replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

/** Same rule as provider_test_product_path() in the database. */
const exclusionPath = (url: string): string =>
  url
    .replace(/[?#].*$/, "")
    .replace(/^.*?\/product\/|\/+$/g, "")
    .toLowerCase();

function decide(
  test: BundledTest,
  { catalogue, exclusions, retiredByHand }: UploadPlanInput,
): Pick<UploadPlanRow, "state" | "reason" | "livePrice"> {
  const refused = (reason: string) =>
    ({ state: "refused", reason, livePrice: null }) as const;

  // By address first, then by name: providers rename tests and move pages.
  const address = addressKey(test.url);
  const rows = catalogue.filter((row) => row.provider_id === test.providerId);
  const matches = [
    ...rows.filter((row) => address && addressKey(row.url) === address),
    ...rows.filter((row) => nameKey(row.test_name) === nameKey(test.name)),
  ];
  const live = matches.find((row) => row.is_active);
  if (live)
    return {
      state: "listed",
      reason: "Already listed. Price sync keeps its price.",
      livePrice: live.price,
    };
  if (matches.some((row) => retiredByHand.has(row.id)))
    return refused("Retired by hand, so it stays off the site.");
  if (matches.length > 0)
    return refused(
      "In the catalogue but switched off. This tab does not switch tests back on.",
    );

  const productPage = PRODUCT_PAGE[test.providerId];
  if (!productPage) return refused("This provider has no listings here.");
  if (!Number.isFinite(test.price) || test.price <= 0)
    return refused("The list has no price for it.");
  const link = verifiedProviderUrl(test.url, test.providerId);
  if (!link) return refused("The link is not on the provider's own site.");
  if (link.pathname === "/")
    return refused("The link opens the provider's homepage, not a test.");
  if (!productPage.test(link.pathname))
    return refused("The link does not open a product page.");
  const exclusion = exclusions.find(
    (row) =>
      row.provider_id === test.providerId &&
      row.product_path === exclusionPath(test.url),
  );
  if (exclusion) return refused(`Kept off the site: ${exclusion.reason}`);
  return { state: "new", reason: "Not listed yet.", livePrice: null };
}

export function planTestUpload(input: UploadPlanInput): UploadPlanRow[] {
  return input.tests.map((test) => ({ ...test, ...decide(test, input) }));
}
