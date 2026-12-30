/** Rows of the Test catalogue tab: each master test with its linked listings. */
export interface MasterTest {
  id: string;
  test_name: string;
  category: string;
  sample_type: string | null;
  biomarkers: unknown;
}

export interface Listing {
  id: string;
  provider_id: string;
  test_name: string;
  price: number | null;
  category: string | null;
}

export interface CatalogueLink {
  test_master_id: string | null;
  provider_id: string;
  provider_test_uuid: string | null;
  provider_test_name: string | null;
}

export interface CatalogueRow extends MasterTest {
  providers: Listing[];
}

const nameKey = (providerId: string, testName: string): string =>
  `${providerId}\u0000${testName}`;

/**
 * Puts a listing under a master test only when provider_test_mapping links
 * them. The tab used to match names that contain each other: on 29 December
 * 2026 that gave 697 provider matches where the database holds 436, so its
 * lowest and highest prices came from other tests.
 */
export function catalogueRows(
  masters: readonly MasterTest[],
  listings: readonly Listing[],
  links: readonly CatalogueLink[],
): CatalogueRow[] {
  const byId = new Map(listings.map((listing) => [listing.id, listing]));
  const byName = new Map(
    listings.map((listing) => [
      nameKey(listing.provider_id, listing.test_name),
      listing,
    ]),
  );
  const linked = new Map<string, Map<string, Listing>>();
  for (const link of links) {
    // Older links have no id. A link to a test that is no longer listed is
    // left out.
    const listing = link.provider_test_uuid
      ? byId.get(link.provider_test_uuid)
      : byName.get(nameKey(link.provider_id, link.provider_test_name ?? ""));
    if (!listing || !link.test_master_id) continue;
    const own = linked.get(link.test_master_id) ?? new Map<string, Listing>();
    linked.set(link.test_master_id, own.set(listing.id, listing));
  }
  return masters.map((master) => ({
    ...master,
    providers: [...(linked.get(master.id)?.values() ?? [])].sort((a, b) =>
      a.provider_id.localeCompare(b.provider_id),
    ),
  }));
}

/** The lowest and highest price of a row. Null when no listing has a price. */
export function priceRange(
  row: CatalogueRow,
): { min: number; max: number } | null {
  const prices = row.providers.flatMap((listing) =>
    listing.price === null ? [] : [listing.price],
  );
  return prices.length > 0
    ? { min: Math.min(...prices), max: Math.max(...prices) }
    : null;
}

/** How many biomarkers a stored list names. Null when it names none: unknown, not 0. */
export function biomarkerCount(biomarkers: unknown): number | null {
  const count =
    typeof biomarkers === "object" && biomarkers !== null
      ? Object.keys(biomarkers).length
      : 0;
  return count > 0 ? count : null;
}

/** True when the words are in a row's name, its category or a provider's name. */
export function matchesSearch(
  row: CatalogueRow,
  search: string,
  providerName: (id: string) => string,
): boolean {
  const words = search.trim().toLowerCase();
  return [
    row.test_name,
    row.category,
    ...row.providers.flatMap((p) => [
      p.provider_id,
      providerName(p.provider_id),
    ]),
  ].some((text) => text.toLowerCase().includes(words));
}
