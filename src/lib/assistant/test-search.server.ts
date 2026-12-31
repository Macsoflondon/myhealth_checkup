import { providers } from "@/constants/providers";
import {
  otherRoutes,
  priceHeadline,
  routeNote,
  routePriceText,
} from "@/lib/collection-routes";
import { countWording, measuredLabel } from "@/lib/measured-label";
import { sampleTypeLabel } from "@/lib/sampleType";
import { fetchViewPricing, type ViewPricing } from "@/lib/viewPricing";
import {
  fetchSoldOutTestIds,
  soldOutTestIdSet,
} from "@/services/sold-out-tests";
import type { ClaudeTool } from "../../../supabase/functions/_shared/claude-stream";
import {
  canBeBoughtAlone,
  CATALOGUE_COLUMNS,
  costWithSample,
  matchTests,
  normaliseText,
  onePerProvider,
  testMarkers,
  type CatalogueTest,
} from "../../../supabase/functions/_shared/test-match";
import { isForUnder18 } from "../../../supabase/functions/_shared/under-age";

export interface ListedTest extends CatalogueTest {
  turnaround_days_text: string | null;
  biomarker_count_qualifier?: string | null;
  measurement_type?: string | null;
  food_count?: number | null;
}

export const SEARCH_COLUMNS = `${CATALOGUE_COLUMNS}, turnaround_days_text, biomarker_count_qualifier, measurement_type, food_count`;

export const SEARCH_TOOL: ClaudeTool = {
  name: "search_tests",
  description:
    "Searches every test on YourHealth Checkup by test name, biomarker or health topic. Returns the cheapest tests of each kind, with each price, what it covers and the test's page. match says why a test was found: name (named for the search), includes (lists it among its biomarkers) or topic (lists biomarkers linked to the topic). For how much a test measures, use count_in_words as it is. Search for 'blood test' to see a provider's cheapest tests.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["query"],
    properties: {
      query: {
        type: "string",
        description:
          "One test name, biomarker or topic, such as 'thyroid', 'ferritin' or 'full blood count'.",
      },
      provider_id: {
        type: "string",
        enum: providers.map(({ id }) => id),
        description: `Only this provider's tests. Leave it out to search every provider. ${providers
          .map(({ id, name }) => `${id} is ${name}`)
          .join(", ")}.`,
      },
    },
  },
};

interface PriceLine {
  /** The way of giving the sample that the price covers. */
  way: string;
  price: string;
  note: string | null;
}

interface FoundTest {
  name: string;
  provider: string;
  page: string;
  /** Why it was found. */
  match: "name" | "includes" | "topic";
  prices: PriceLine[];
  /** The listed biomarkers that match the search. */
  matched_biomarkers: string[];
  biomarkers: string[];
  biomarker_count: number | null;
  /** The word the provider puts before its count, such as "up to". */
  biomarker_count_qualifier: string | null;
  /** What the count counts, as the listing stores it. */
  measurement_type: string | null;
  food_count: number | null;
  /** All of that in words, as the test's card says it. */
  count_in_words: string | null;
  turnaround: string | null;
  sample: string | null;
}

export type SearchAnswer =
  | {
      matches: { named: number; include: number };
      tests: FoundTest[];
      note?: string;
    }
  | { error: string };

const PER_GROUP = 5;
/** With fewer matches than this, tests linked to the topic fill the list. */
const FEW = 4;
const FILLED = 8;
const MAX_QUERY = 80;
const MAX_LABELS = 40;

const FILLER = new Set(
  "a an and any at best blood cheap cheapest check for home in include includes including kit kits level levels of private test testing tests that the uk what which with".split(
    " ",
  ),
);

/** The words of a search that say what to look for. None means any test. */
const searchWords = (query: string): string[] =>
  normaliseText(query)
    .split(" ")
    .filter((word) => word !== "" && !FILLER.has(word))
    .map((word) => (word.length > 3 ? word.replace(/s$/, "") : word));

const holds = (text: string, words: readonly string[]): boolean => {
  const own = normaliseText(text).split(" ");
  return words.every((word) =>
    own.some((o) => o === word || (word.length > 3 && o.startsWith(word))),
  );
};

const labelsOf = (test: CatalogueTest): string[] =>
  Array.isArray(test.biomarkers_list)
    ? test.biomarkers_list.filter(
        (label): label is string => typeof label === "string",
      )
    : [];

const markersIn = (text: string) =>
  testMarkers({ test_name: text, biomarkers_list: null });

const cheapestFirst = (a: ListedTest, b: ListedTest) =>
  (costWithSample(a) ?? Infinity) - (costWithSample(b) ?? Infinity) ||
  (a.id < b.id ? -1 : 1);

interface Found {
  test: ListedTest;
  match: FoundTest["match"];
}

/** The listed tests a search finds, and how many there are in all. */
export function findTests(
  query: string,
  tests: readonly ListedTest[],
): { named: number; include: number; found: Found[] } {
  const words = searchWords(query);
  const asked = [...markersIn(query)];
  const sold = tests.filter(canBeBoughtAlone);
  if (normaliseText(query) === "") return { named: 0, include: 0, found: [] };

  const hasAll = (markers: ReadonlySet<string>) =>
    asked.length > 0 && asked.every((id) => markers.has(id));
  const named = sold.filter(
    ({ test_name }) => holds(test_name, words) || hasAll(markersIn(test_name)),
  );
  const isNamed = new Set(named);
  const include = sold.filter(
    (test) =>
      !isNamed.has(test) &&
      (labelsOf(test).some((label) => holds(label, words)) ||
        hasAll(testMarkers(test))),
  );
  const found: Found[] = [
    ...named
      .sort(cheapestFirst)
      .slice(0, PER_GROUP)
      .map((test) => ({ test, match: "name" as const })),
    ...include
      .sort(cheapestFirst)
      .slice(0, PER_GROUP)
      .map((test) => ({ test, match: "includes" as const })),
  ];
  if (found.length < FEW) {
    // "Tired all the time", by the test finder's own rules.
    const { ranked, understood } = matchTests(
      { text: query, sex: null, method: null },
      sold.filter((test) => !found.some((hit) => hit.test === test)),
    );
    const byId = new Map(sold.map((test) => [test.id, test]));
    if (understood)
      for (const { test } of onePerProvider(ranked, FILLED - found.length)) {
        const listed = byId.get(test.id);
        if (listed) found.push({ test: listed, match: "topic" });
      }
  }
  return { named: named.length, include: include.length, found };
}

function pricesOf(pricing: ViewPricing): PriceLine[] {
  const first = priceHeadline(pricing);
  return [
    { way: first.label, price: first.text, note: first.note },
    ...otherRoutes(pricing).map((offer) => ({
      way: offer.label,
      price: routePriceText(offer),
      note: pricing.price === null ? null : routeNote(offer, pricing.price),
    })),
  ];
}

/** Provider text on one line and cut, so a listing cannot flood a reply. */
const clip = (text: string, max: number) =>
  text.replace(/\s+/g, " ").trim().slice(0, max);

function toFoundTest(
  { test, match }: Found,
  pricing: ViewPricing,
  query: string,
): FoundTest {
  const words = searchWords(query);
  const asked = markersIn(query);
  const labels = labelsOf(test).map((label) => clip(label, 80));
  return {
    name: clip(test.test_name, 160),
    provider: test.provider_name ?? test.provider_id,
    page: `/provider/${encodeURIComponent(test.provider_id)}/tests/${encodeURIComponent(test.id)}`,
    match,
    prices: pricesOf(pricing),
    matched_biomarkers: labels
      .filter(
        (label) =>
          (words.length > 0 && holds(label, words)) ||
          [...markersIn(label)].some((id) => asked.has(id)),
      )
      .slice(0, 8),
    biomarkers: labels.slice(0, MAX_LABELS),
    // A list that names a panel counts lines, not biomarkers: only the words go.
    biomarker_count:
      pricing.count_label && countWording(test) === null
        ? null
        : test.biomarker_count,
    biomarker_count_qualifier: test.biomarker_count_qualifier ?? null,
    measurement_type: test.measurement_type ?? null,
    food_count: test.food_count ?? null,
    count_in_words: measuredLabel({ ...test, count_label: countWording(test) }),
    turnaround: test.turnaround_days_text
      ? clip(test.turnaround_days_text, 80)
      : null,
    sample: sampleTypeLabel(test.sample_type),
  };
}

/**
 * Runs one search. Prices are read live, by id, for the tests it found. A
 * test its provider has sold out is not offered: the search returns the
 * cheapest tests of each kind, and nobody can buy that one today.
 */
export async function searchTests(
  input: Record<string, unknown>,
  readTests: () => Promise<readonly ListedTest[]>,
  readSoldOut: () => Promise<readonly string[]> = fetchSoldOutTestIds,
): Promise<SearchAnswer> {
  const { query, provider_id: providerId } = input;
  if (typeof query !== "string" || query.trim() === "")
    return { error: "Give a test name or a biomarker to search for." };
  const text = query.slice(0, MAX_QUERY);
  if (isForUnder18(query))
    return {
      error:
        "No search was made. The tests listed are for adults. Say that a GP is the right first step for anyone under 18.",
    };
  try {
    const [listed, soldOut] = await Promise.all([
      readTests(),
      soldOutTestIdSet(readSoldOut),
    ]);
    const all = listed.filter(
      (test) => test.provider_id !== "thriva" && !soldOut.has(test.id),
    );
    const { named, include, found } = findTests(
      text,
      typeof providerId === "string"
        ? all.filter((test) => test.provider_id === providerId)
        : all,
    );
    const pricing = await fetchViewPricing(found.map(({ test }) => test.id));
    const tests = found.flatMap((hit) => {
      const live = pricing.get(hit.test.id);
      return live ? [toFoundTest(hit, live, text)] : [];
    });
    return {
      matches: { named, include },
      tests,
      ...(tests.length === 0
        ? { note: "No listed test matches. Say so, and suggest other words." }
        : {}),
    };
  } catch {
    return { error: "The list of tests could not be read just now." };
  }
}
