import { beforeEach, describe, expect, it, vi } from "vitest";
import { findTests, searchTests, type ListedTest } from "../test-search.server";

const fetchViewPricing = vi.hoisted(() => vi.fn());
vi.mock("@/lib/viewPricing", () => ({ fetchViewPricing }));
// The list of sold-out tests, read once per search. None by default.
const soldOutIds = vi.hoisted(() => vi.fn(async (): Promise<string[]> => []));
vi.mock("@/services/sold-out-tests", async () => ({
  ...(await vi.importActual<typeof import("@/services/sold-out-tests")>(
    "@/services/sold-out-tests",
  )),
  fetchSoldOutTestIds: soldOutIds,
}));

const row = (
  id: string,
  provider: string,
  name: string,
  cost: number,
  biomarkers: string[],
  over: Partial<ListedTest> = {},
): ListedTest => ({
  id,
  test_name: name,
  provider_id: provider,
  provider_name: provider,
  price: cost,
  total_expected_cost: cost,
  collection_fee_type: "none",
  collection_fee_amount: null,
  collection_fee_note: null,
  category_primary: "general-health",
  biomarker_count: biomarkers.length,
  sample_type: "venous",
  home_kit_available: true,
  clinic_visit_available: true,
  biomarkers_list: biomarkers,
  is_addon: false,
  turnaround_days_text: null,
  ...over,
});

const TESTS = [
  row("dear", "medichecks", "Ferritin Blood Test", 65, ["Ferritin"]),
  row("own-draw", "medichecks", "Ferritin Check", 30, ["Ferritin"], {
    collection_fee_type: "self_arranged",
    collection_fee_amount: 45,
  }),
  row("cheap", "clinilabs", "Iron and Ferritin Test", 50, ["Iron", "Ferritin"]),
  row("addon", "lola-health", "Ferritin", 12, ["Ferritin"], { is_addon: true }),
  row("free", "randox", "Ferritin Offer", 0, ["Ferritin"]),
  row("panel", "goodbody-clinic", "Vitality Profile", 99, [
    "Serum Ferritin",
    "Homocysteine",
    "TSH",
    "Free T4",
  ]),
  row("a1c", "randox", "Diabetes Check", 40, ["Haemoglobin A1c"]),
];
const ids = (query: string) =>
  findTests(query, TESTS).found.map(({ test, match }) => `${match}:${test.id}`);

describe("findTests", () => {
  it("finds tests by name and by biomarker, cheapest first with the sample taken", () => {
    expect(ids("ferritin")).toEqual([
      "name:cheap",
      "name:dear",
      "name:own-draw",
      "includes:panel",
    ]);
    expect(findTests("Cheapest ferritin blood tests", TESTS)).toMatchObject({
      named: 3,
      include: 1,
    });
    expect(ids("homocysteine")).toEqual(["includes:panel"]);
    expect(ids("HbA1c")[0]).toBe("includes:a1c");
    expect(ids("blood test")).toHaveLength(5);
  });

  it("falls back to the topic, and never to unrelated tests", () => {
    expect(ids("tired all the time")).toContain("topic:panel");
    const named = [
      ...TESTS,
      row("tatt", "randox", "Tired All the Time", 90, []),
    ];
    expect(
      findTests("tired all the time", named).found.map(({ match }) => match),
    ).toEqual(["name", "topic"]);
    expect(ids("parking permit")).toEqual([]);
    expect(ids("!!!")).toEqual([]);
  });
});

describe("searchTests", () => {
  const read = () => Promise.resolve(TESTS);
  beforeEach(() => {
    fetchViewPricing.mockReset();
    fetchViewPricing.mockImplementation((wanted: string[]) =>
      Promise.resolve(
        new Map(
          wanted
            .filter((id) => id !== "dear")
            .map((id) => [
              id,
              {
                id,
                price: 30,
                collection_routes: [
                  {
                    route: "self_arranged",
                    label: "Arrange your own blood draw",
                    cost: "not_included",
                    fee: null,
                    total: 30,
                  },
                  {
                    route: "clinic",
                    label: "Clinic blood draw",
                    cost: "from",
                    fee: 45,
                    total: 75,
                  },
                ],
              },
            ]),
        ),
      ),
    );
  });

  it("gives live prices with what each covers, and drops a test no longer listed", async () => {
    const answer = await searchTests({ query: "ferritin" }, read);
    if ("error" in answer) throw new Error(answer.error);
    expect(answer.tests.map(({ page }) => page)).toEqual([
      "/provider/clinilabs/tests/cheap",
      "/provider/medichecks/tests/own-draw",
      "/provider/goodbody-clinic/tests/panel",
    ]);
    expect(answer.tests[0]?.prices).toEqual([
      {
        way: "Arrange your own blood draw",
        price: "£30.00",
        note: "Blood draw not included",
      },
      {
        way: "Clinic blood draw",
        price: "From £75.00",
        note: "£30 test + clinic visit from £45",
      },
    ]);
    expect(answer.tests[2]?.matched_biomarkers).toEqual(["Serum Ferritin"]);
  });

  it("keeps to one provider when asked, and says when nothing matches", async () => {
    const one = await searchTests(
      { query: "ferritin", provider_id: "goodbody-clinic" },
      read,
    );
    expect(one).toMatchObject({ matches: { named: 0, include: 1 } });
    expect(
      await searchTests({ query: "ferritin", provider_id: "thriva" }, () =>
        Promise.resolve([{ ...TESTS[0]!, provider_id: "thriva" }]),
      ),
    ).toMatchObject({
      tests: [],
      note: expect.stringMatching(/No listed test/),
    });
  });

  it("answers a bad input or a failed read in words", async () => {
    for (const input of [{}, { query: " " }, { query: 5 }])
      expect(await searchTests(input, read)).toHaveProperty("error");
    expect(
      await searchTests({ query: "ferritin" }, () =>
        Promise.reject(new Error("db password")),
      ),
    ).toEqual({ error: "The list of tests could not be read just now." });
  });

  it("cuts provider text so a listing cannot flood a reply", async () => {
    const answer = await searchTests({ query: "ferritin" }, () =>
      Promise.resolve([
        row("big", "randox", `Ferritin ${"x ".repeat(900)}`, 10, [
          "Ferritin",
          ...Array.from(
            { length: 300 },
            (_, i) => `Marker ${i} ${"y".repeat(300)}`,
          ),
        ]),
      ]),
    );
    expect(JSON.stringify(answer).length).toBeLessThan(5_000);
  });

  it("makes no search for a child", async () => {
    const read = vi.fn(async () => TESTS);
    const answer = await searchTests({ query: "toddler iron test" }, read);
    expect(answer).toMatchObject({ error: expect.stringMatching(/GP/) });
    expect(read).not.toHaveBeenCalled();
  });

  it("does not offer a test its provider has sold out", async () => {
    soldOutIds.mockResolvedValueOnce(["cheap"]);
    const answer = await searchTests({ query: "ferritin" }, read);
    if ("error" in answer) throw new Error(answer.error);
    expect(answer.tests.map(({ page }) => page)).toEqual([
      "/provider/medichecks/tests/own-draw",
      "/provider/goodbody-clinic/tests/panel",
    ]);
  });

  it("offers every test when the stock list cannot be read: stock not known changes nothing", async () => {
    const answer = await searchTests({ query: "ferritin" }, read, () =>
      Promise.reject(new Error("no such column")),
    );
    if ("error" in answer) throw new Error(answer.error);
    expect(answer.tests.map(({ page }) => page)).toEqual([
      "/provider/clinilabs/tests/cheap",
      "/provider/medichecks/tests/own-draw",
      "/provider/goodbody-clinic/tests/panel",
    ]);
  });

  it("gives a count with the provider's word, its unit and the foods", async () => {
    const counted = [
      row("up-to", "randox", "Zinc Panel", 90, ["Zinc"], {
        biomarker_count: 150,
        biomarker_count_qualifier: "up to",
        measurement_type: "biomarkers",
      }),
      row("foods", "goodbody-clinic", "Zinc Foods", 95, [], {
        biomarker_count: null,
        measurement_type: "foods_and_drinks",
        food_count: 200,
      }),
      row("plain", "clinilabs", "Zinc", 20, ["Zinc"]),
    ];
    const answer = await searchTests({ query: "zinc" }, () =>
      Promise.resolve(counted),
    );
    const tests = "tests" in answer ? answer.tests : [];
    expect(
      Object.fromEntries(
        tests.map((t) => [
          t.name,
          [
            t.biomarker_count,
            t.biomarker_count_qualifier,
            t.measurement_type,
            t.food_count,
            t.count_in_words,
          ],
        ]),
      ),
    ).toEqual({
      "Zinc Panel": [150, "up to", "biomarkers", null, "Up to 150 biomarkers"],
      "Zinc Foods": [
        null,
        null,
        "foods_and_drinks",
        200,
        "200 foods and drinks",
      ],
      Zinc: [1, null, null, null, "1 biomarker"],
    });
  });

  it("gives no number for a list that names a panel, only the words", async () => {
    const words = "Zinc + Full Blood Count";
    const panel = row("p", "medical-diagnosis", "Zinc Mix", 60, [
      "Zinc",
      "Full Blood Count",
    ]);
    const priced: unknown = await fetchViewPricing(["p"]);
    const [pricing] = (priced as Map<string, object>).values();
    fetchViewPricing.mockResolvedValue(
      new Map([["p", { ...pricing, count_label: words }]]),
    );
    const answer = await searchTests({ query: "zinc" }, () =>
      Promise.resolve([panel]),
    );
    const [found] = "tests" in answer ? answer.tests : [];
    expect(found?.biomarker_count).toBeNull();
    expect(found?.count_in_words).toBe(words);
  });
});
