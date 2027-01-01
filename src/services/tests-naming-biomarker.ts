import { supabase } from "@/integrations/supabase/client";
import { allRows } from "../../supabase/functions/_shared/all-rows";

/** Ids in one request. All of them in one address can be refused as too long. */
const IDS_PER_READ = 100;

/**
 * A Postgres pattern for the words as typed, from the start of a word: "ALT"
 * is not "Cobalt". Every sign that means something in a pattern is escaped, so
 * "Active (bioavailable) Vitamin B12" finds itself.
 */
export const wordStartPattern = (words: string): string => {
  const plain = words.trim().slice(0, 80).trim();
  return `${/^[a-z0-9]/i.test(plain) ? "\\m" : ""}${plain.replace(/[\\^$.|?*+()[\]{}]/g, "\\$&")}`;
};

/**
 * The listed tests that measure a biomarker of this name: by the provider's
 * own label, or by the library's name for it. The biomarker library counts
 * tests from the same two records, so a link from it opens on that many.
 */
async function idsNamingBiomarker(words: string): Promise<string[]> {
  // Signs alone name nothing, and an empty pattern matches every test.
  if (!/[\p{L}\p{N}]/u.test(words)) return [];
  const pattern = wordStartPattern(words);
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

type SearchRow = { id: string; price: number | null };

/**
 * The tests whose text holds the words, with those that measure a biomarker
 * of that name, cheapest first. A provider's description seldom names what it
 * measures: of 101 tests that list ferritin, 65 were not found (01/01/2027).
 */
export async function withTestsNamingBiomarker<T extends SearchRow>(
  words: string,
  matches: Promise<T[]>,
  readByIds: (ids: string[]) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const [found, ids] = await Promise.all([matches, idsNamingBiomarker(words)]);
  const known = new Set(found.map((row) => row.id));
  const missing = ids.filter((id) => !known.has(id));
  const batches: string[][] = [];
  for (let i = 0; i < missing.length; i += IDS_PER_READ)
    batches.push(missing.slice(i, i + IDS_PER_READ));
  const more = await Promise.all(
    batches.map(async (batch) => {
      const { data, error } = await readByIds(batch);
      if (error) throw error;
      return (data ?? []) as T[];
    }),
  );
  if (missing.length === 0) return found;
  return [...found, ...more.flat()].sort(
    (a, b) =>
      (a.price ?? Infinity) - (b.price ?? Infinity) || (a.id < b.id ? -1 : 1),
  );
}
