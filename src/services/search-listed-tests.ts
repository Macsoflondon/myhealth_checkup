import { supabase } from "@/integrations/supabase/client";
import { PROVIDER_NAMES } from "@/constants/provider-names";
import { priceHeadline } from "@/lib/collection-routes";
import { bestMatchFirst, type SearchMatch } from "@/lib/search-match";
import {
  holdsWords,
  sanitiseSearchTerm,
  searchFilters,
  wordStartPattern,
} from "@/lib/search-term";
import { isTestAddon } from "@/lib/test-addon-status";
import { priceRows, type ViewPricingFields } from "@/lib/viewPricing";
import {
  allRows,
  type RowsPage,
} from "../../supabase/functions/_shared/all-rows";

/** Ids in one request. All of them in one address can be refused as too long. */
const IDS_PER_READ = 100;

/**
 * The listed tests that measure a biomarker of this name: by the provider's
 * own label, or by the library's name for it. The biomarker library counts
 * tests from the same two records, so a link from it opens on that many.
 */
async function idsNamingBiomarker(words: string): Promise<string[]> {
  const pattern = wordStartPattern(words);
  if (!pattern) return [];
  type Link = { provider_test_id: string | null };
  const [byLabel, byLibraryName] = await Promise.all([
    allRows<Link>((from, to) =>
      supabase
        .from("provider_test_biomarkers")
        .select("provider_test_id")
        .filter("raw_label", "imatch", pattern)
        .order("id", { ascending: true })
        .range(from, to),
    ),
    allRows<Link>((from, to) =>
      supabase
        .from("biomarker_provider_comparison")
        .select("provider_test_id")
        .filter("biomarker_name", "imatch", pattern)
        .order("provider_test_id", { ascending: true })
        .order("biomarker_id", { ascending: true })
        .range(from, to),
    ),
  ]);
  return [
    ...new Set(
      [...byLabel, ...byLibraryName].flatMap((row) =>
        row.provider_test_id ? [row.provider_test_id] : [],
      ),
    ),
  ];
}

/** Fewer letters than this begin too many words to mean a provider. */
const PROVIDER_LETTERS = 4;

/** The providers whose name begins with the words: "randox", "lola". */
export function providersNamed(words: string): string[] {
  const typed = sanitiseSearchTerm(words).toLowerCase();
  if (typed.length < PROVIDER_LETTERS) return [];
  return Object.entries(PROVIDER_NAMES).flatMap(([id, name]) =>
    name.toLowerCase().startsWith(typed) ? [id] : [],
  );
}

/** A query for listed tests, before the search narrows it. */
interface ListedQuery extends PromiseLike<RowsPage> {
  or(filter: string): ListedQuery;
  in(column: string, values: string[]): ListedQuery;
  range(from: number, to: number): ListedQuery;
}

interface SearchRow {
  id: string;
  test_name: string;
  provider_id: string;
  price: number | null;
  is_addon?: boolean | null;
}

export type FoundTest<T> = T &
  ViewPricingFields & { search_match: SearchMatch };

/**
 * The one search of the listed tests, for the search page and the compare
 * page. `listed` starts a query with the page's own columns, provider and
 * category. It finds:
 *   - every test of a provider of that name;
 *   - the tests whose text holds the words where a word starts, or inside
 *     words when no word starts with them;
 *   - the tests that measure a biomarker of that name. A provider's
 *     description seldom names what it measures: of 101 tests that list
 *     ferritin, 65 were not found by text (01/01/2027).
 * Each says why it was found, and bestMatchFirst() orders them. Any read that
 * fails fails the search: a part is never shown as the whole.
 */
export async function searchListedTests<T extends SearchRow>(
  words: string,
  listed: () => ListedQuery,
): Promise<FoundTest<T>[]> {
  const filters = searchFilters(words);
  if (filters.length === 0) return [];

  const byText = async (): Promise<{ rows: T[]; insideWords: boolean }> => {
    for (const filter of filters) {
      const rows = await allRows<T>((from, to) =>
        listed().or(filter).range(from, to),
      );
      if (rows.length > 0)
        return { rows, insideWords: filter === filters.at(-1) };
    }
    return { rows: [], insideWords: false };
  };
  const providers = providersNamed(words);
  const byProvider = async (): Promise<T[]> =>
    providers.length === 0
      ? []
      : allRows<T>((from, to) =>
          listed().in("provider_id", providers).range(from, to),
        );

  const [ofProvider, inText, measuring] = await Promise.all([
    byProvider(),
    byText(),
    idsNamingBiomarker(words),
  ]);
  const found = new Map(
    [...ofProvider, ...inText.rows].map((row) => [row.id, row]),
  );
  const missing = measuring.filter((id) => !found.has(id));
  const batches: string[][] = [];
  for (let i = 0; i < missing.length; i += IDS_PER_READ)
    batches.push(missing.slice(i, i + IDS_PER_READ));
  const more = await Promise.all(
    batches.map((ids) =>
      allRows<T>((from, to) => listed().in("id", ids).range(from, to)),
    ),
  );
  for (const row of more.flat()) found.set(row.id, row);

  const fromProvider = new Set(ofProvider.map((row) => row.id));
  const measures = new Set(measuring);
  const typed = sanitiseSearchTerm(words);
  const matchOf = (row: T): SearchMatch => {
    if (fromProvider.has(row.id)) return "provider";
    if (
      holdsWords(row.test_name, typed) ||
      (inText.insideWords &&
        row.test_name.toLowerCase().includes(typed.toLowerCase()))
    )
      return "name";
    return measures.has(row.id) ? "measures" : "mentions";
  };
  const priced = await priceRows([...found.values()]);
  return bestMatchFirst(
    priced.map((row) => ({ ...row, search_match: matchOf(row) })),
    {
      isAddon: isTestAddon,
      // The price each card shows, its collection fee included.
      price: (row) => priceHeadline(row).amount,
    },
  );
}
