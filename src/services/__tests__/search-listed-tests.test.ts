import { expect, it, vi } from "vitest";
import { queryStub, type StubCall } from "@/test/query-stub";

const db = vi.hoisted(() => ({
  from: undefined as unknown as (table: string) => unknown,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.from(table) },
}));

import { testsApi } from "@/api/supabase/tests.api";
import { CompareService } from "@/services/CompareService";
import { providersNamed } from "@/services/search-listed-tests";

const argsOf = (calls: StubCall[], method: string) =>
  calls.filter(([name]) => name === method).map(([, args]) => args);

/** Live rows of 01/01/2027: what each says, and what it lists. */
const row = (
  id: string,
  provider_id: string,
  test_name: string,
  price: number,
  is_addon = false,
) => ({ id, provider_id, test_name, price, is_addon });
const FERRITIN = row("a", "london-health-company", "Ferritin Blood Test", 19);
const VITAMIN_D = row("b", "london-health-company", "Vitamin D Kit", 33);
const DRIVER = row("c", "medichecks", "Driver's Mini Blood Test", 29);
const ADDON = row("d", "lola-health", "Vitamin D Add-on", 12, true);
const DEARER = row("e", "medichecks", "Vitamin D (25 OH) Blood Test", 39);
const ALL = [FERRITIN, VITAMIN_D, DRIVER, ADDON, DEARER];

const answers = (text: typeof ALL, listing: typeof ALL) => {
  const stub = queryStub((table, calls) => {
    if (table === "provider_test_biomarkers")
      return {
        data: listing.map(({ id }) => ({ provider_test_id: id })),
        error: null,
      };
    if (
      table === "biomarker_provider_comparison" ||
      table === "provider_collection_fee_rules"
    )
      return { data: [], error: null };
    if (argsOf(calls, "or").length > 0) return { data: text, error: null };
    const wanted = argsOf(calls, "in");
    return {
      data: ALL.filter((test) =>
        wanted.every(([column, values]) =>
          (values as string[]).includes(
            String(test[column as keyof typeof test]),
          ),
        ),
      ),
      error: null,
    };
  });
  db.from = stub.from;
  return stub;
};

const pages = [
  [
    "the search page",
    async (words: string) =>
      (await testsApi.searchTests(words)).data?.map((test) => [
        test.id,
        test.search_match,
      ]),
  ],
  [
    "the compare page",
    async (words: string) =>
      (await CompareService.searchTests(words)).map((test) => [
        test.id,
        test.searchMatch,
      ]),
  ],
] as const;

it.each(pages)(
  "%s opens a search on the tests named for it, add-ons after them",
  async (_page, search) => {
    // By price alone this opened on the add-on, then the ferritin test.
    answers([ADDON, FERRITIN, VITAMIN_D, DEARER], [DRIVER, VITAMIN_D]);
    expect(await search("vitamin d")).toEqual([
      ["b", "name"],
      ["e", "name"],
      ["d", "name"],
      ["c", "measures"],
      ["a", "mentions"],
    ]);
  },
);

it.each(pages)("%s finds a provider by its name", async (_page, search) => {
  // "Search tests or providers", said the box, and "medichecks" found 3 of
  // its 192 tests (01/01/2027).
  answers([], []);
  expect(await search("Medichecks")).toEqual([
    ["c", "provider"],
    ["e", "provider"],
  ]);
});

it("takes the first letters of a provider's name, and no common word, for it", () => {
  expect(providersNamed("lola")).toEqual(["lola-health"]);
  expect(providersNamed("edge")).toEqual(["sports-blood-tests"]);
  expect(providersNamed("randox health")).toContain("randox");
  for (const words of ["iron", "health", "blood", "lo", "male hormone", ""])
    expect(providersNamed(words), words).toEqual([]);
});

it("a search with one read that failed is a failed search", async () => {
  const { from } = answers([VITAMIN_D], []);
  db.from = (table) =>
    table === "provider_test_biomarkers"
      ? queryStub(() => ({ data: null, error: { message: "down" } })).from(
          table,
        )
      : from(table);
  await expect(CompareService.searchTests("vitamin d")).rejects.toBeTruthy();
  expect((await testsApi.searchTests("vitamin d")).data).toBeNull();
});

it("keeps a search to the category the page shows, a narrower one too", async () => {
  // On /compare?category=menopause a search read every kind of test.
  const stub = answers([], []);
  await CompareService.searchTests("vitamin d", ["all"], "menopause");
  const searches = stub.queries.filter(
    ({ table, calls }) =>
      table === "provider_tests" && argsOf(calls, "range").length > 0,
  );
  expect(searches.length).toBeGreaterThan(0);
  for (const { calls } of searches)
    expect(argsOf(calls, "or").flat()).toContainEqual(
      expect.stringContaining("test_name.ilike.%menopause%"),
    );
  const before = stub.queries.length;
  expect(
    await CompareService.searchTests("vitamin d", ["all"], 'x",price.gt.0'),
  ).toEqual([]);
  expect(stub.queries).toHaveLength(before);
});
