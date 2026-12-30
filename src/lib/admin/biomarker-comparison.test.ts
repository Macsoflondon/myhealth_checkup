import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  LOLA_QUARTERS,
  newestRunPerPart,
  onlyIn,
  summariseComparison,
  type SyncRunDetail,
  type SyncRunRow,
} from "./biomarker-comparison";

const run = (extra: Partial<SyncRunRow>): SyncRunRow => ({
  id: "r1",
  provider_id: "medichecks",
  started_at: "2026-12-29T00:00:00Z",
  finished_at: "2026-12-29T00:01:00Z",
  part: null,
  page: null,
  batch_index: null,
  offset: null,
  ...extra,
});
const detail = (extra: Partial<SyncRunDetail>): SyncRunDetail => ({
  id: "r1",
  provider_id: "medical-diagnosis",
  finished_at: "2026-12-29T00:16:30Z",
  biomarker_check: null,
  review_items: [],
  ...extra,
});

describe("choosing the runs to read", () => {
  it("takes the newest run of each part", () => {
    const chosen = newestRunPerPart([
      run({ id: "p2-new", part: 2 }),
      run({ id: "p1-new", part: 1 }),
      run({ id: "p2-old", part: 2 }),
      run({ id: "p1-old", part: 1 }),
    ]);
    expect(chosen.map((r) => r.id)).toEqual(["p2-new", "p1-new"]);
  });

  it("numbers the parts of older runs the way the new ones do", () => {
    // A new run of a part replaces the older run of the same part.
    const chosen = newestRunPerPart([
      run({ id: "md-new", provider_id: "medical-diagnosis", part: 5 }),
      run({ id: "md-old", provider_id: "medical-diagnosis", batch_index: 4 }),
      run({ id: "mc-old", page: 3 }),
      run({ id: "rx-old", provider_id: "randox", offset: 40 }),
      run({ id: "rx-first", provider_id: "randox", offset: 0 }),
    ]);
    expect(chosen.map((r) => r.id)).toEqual([
      "md-new",
      "mc-old",
      "rx-old",
      "rx-first",
    ]);
  });

  it("keeps the last good comparison when the newest run recorded none", () => {
    const chosen = newestRunPerPart([
      run({ id: "failed" }),
      run({ id: "good", part: 1 }),
    ]);
    expect(chosen.map((r) => r.id)).toEqual(["good"]);
  });

  it("ignores a run that has not finished", () => {
    expect(newestRunPerPart([run({ finished_at: null, part: 1 })])).toEqual([]);
  });
});

describe("a provider's figures", () => {
  it("adds up its parts and dates them by the oldest", () => {
    const { providers } = summariseComparison(
      ["medichecks"],
      [
        detail({
          id: "a",
          provider_id: "medichecks",
          finished_at: "2026-12-29T00:01:00Z",
          biomarker_check: {
            part: 1,
            compared: 10,
            match: 9,
            differ: 1,
            unreadable: 2,
            filled: 1,
          },
        }),
        detail({
          id: "b",
          provider_id: "medichecks",
          finished_at: "2026-12-29T00:03:00Z",
          biomarker_check: {
            part: 2,
            compared: 5,
            match: 5,
            differ: 0,
            unreadable: 0,
            filled: 0,
          },
        }),
      ],
    );
    expect(providers[0]).toEqual({
      providerId: "medichecks",
      state: "compared",
      checkedAt: "2026-12-29T00:01:00Z",
      compared: 15,
      match: 14,
      differ: 1,
      unreadable: 2,
      filled: 1,
      partsMissing: 0,
    });
  });

  it("never shows a run without a comparison as a match", () => {
    const { providers } = summariseComparison(
      ["clinilabs", "sports-blood-tests", "randox"],
      [detail({ provider_id: "clinilabs" })],
    );
    expect(providers.map((p) => [p.state, p.match, p.compared])).toEqual([
      ["not_compared", 0, 0],
      ["no_comparison_in_sync", 0, 0],
      ["not_compared", 0, 0],
    ]);
    expect(providers.every((p) => p.checkedAt === null)).toBe(true);
  });

  it("says how many parts are still waiting for their first comparison", () => {
    const { providers } = summariseComparison(
      ["medical-diagnosis"],
      [
        detail({
          id: "new",
          biomarker_check: { part: 1, compared: 3, match: 3, differ: 0 },
        }),
        detail({ id: "old" }),
      ],
    );
    expect(providers[0]).toMatchObject({ state: "compared", partsMissing: 1 });
  });
});

describe("the differences", () => {
  it("carries both lists, the counts and the page", () => {
    const { differences } = summariseComparison(
      ["medical-diagnosis"],
      [
        detail({
          biomarker_check: { part: 1, compared: 1, match: 0, differ: 1 },
          review_items: [
            {
              kind: "biomarkers",
              message: "List differs",
              test_id: "t1",
              test_name: "Kidney Profile",
              url: "https://www.medical-diagnosis.co.uk/exam/kidney/",
              stored: ["Creatinine", "Magnesium"],
              provider: ["Creatinine", "Urea"],
              stored_count: 2,
              provider_count: 2,
            },
            { kind: "stock", message: "Out of stock" },
          ],
        }),
      ],
    );
    expect(differences).toEqual([
      {
        key: "r1:0",
        runId: "r1",
        providerId: "medical-diagnosis",
        testId: "t1",
        testName: "Kidney Profile",
        url: "https://www.medical-diagnosis.co.uk/exam/kidney/",
        stored: ["Creatinine", "Magnesium"],
        provider: ["Creatinine", "Urea"],
        storedCount: 2,
        providerCount: 2,
      },
    ]);
    expect([
      ...onlyIn(["Creatinine", "Magnesium"], ["creatinine ", "Urea"]),
    ]).toEqual(["Magnesium"]);
  });

  it("reads the messages of 28 December's runs", () => {
    const { differences } = summariseComparison(
      ["medical-diagnosis", "medichecks"],
      [
        detail({
          review_items: [
            {
              url: "https://www.medical-diagnosis.co.uk/exam/profiles/health-checks-profiles/mens-essentials-plus/",
              message:
                "biomarker list differs from stored list (16 vs 11); not written",
            },
            {
              url: "https://x.test/a",
              message: "out of stock on the provider's page",
            },
          ],
        }),
        detail({
          id: "r2",
          provider_id: "medichecks",
          review_items: [
            {
              message:
                "Nickel Urine Test: provider states 5 biomarkers, page lists 3",
            },
          ],
        }),
      ],
    );
    expect(
      differences.map((d) => [
        d.testName,
        d.providerCount,
        d.storedCount,
        d.stored,
      ]),
    ).toEqual([
      ["Mens essentials plus", 16, 11, null],
      ["Nickel Urine Test", 5, 3, null],
    ]);
  });

  it("counts the differences a sync found but did not store", () => {
    const { differencesNotListed } = summariseComparison(
      ["medical-diagnosis"],
      [
        detail({
          biomarker_check: { part: 1, compared: 80, match: 20, differ: 60 },
          review_items: Array.from({ length: 50 }, (_, i) => ({
            kind: "biomarkers",
            message: "x",
            test_name: `Test ${i}`,
          })),
        }),
      ],
    );
    expect(differencesNotListed).toBe(10);
  });

  it("copes with damaged metadata", () => {
    for (const bad of [null, "text", 4, [null, "lola: old style", 7], [{}]])
      expect(
        summariseComparison(
          ["lola-health"],
          [
            detail({
              provider_id: "lola-health",
              review_items: bad,
              biomarker_check: { compared: "many", unreadable_tests: "none" },
            }),
          ],
        ).differences,
      ).toEqual([]);
  });

  it("lists the pages that could not be read, with the reason", () => {
    const { unreadable } = summariseComparison(
      ["randox"],
      [
        detail({
          provider_id: "randox",
          biomarker_check: {
            unreadable: 1,
            unreadable_tests: [
              {
                test_id: "t9",
                test_name: "AMH Test",
                url: null,
                reason: "The page lists no biomarkers.",
              },
            ],
          },
        }),
      ],
    );
    expect(unreadable).toEqual([
      {
        providerId: "randox",
        testId: "t9",
        testName: "AMH Test",
        url: null,
        reason: "The page lists no biomarkers.",
      },
    ]);
  });
});

describe("Lola Health, compared a quarter at a time", () => {
  const quarter = (part: number) =>
    detail({
      id: `q${part}`,
      provider_id: "lola-health",
      biomarker_check: { part, compared: 24, match: 24, differ: 0 },
    });

  it("says how many quarters no run compared", () => {
    const [lola] = summariseComparison(
      ["lola-health"],
      [quarter(1), quarter(2), quarter(4)],
    ).providers;
    expect(lola).toMatchObject({ compared: 72, partsMissing: 1 });
    expect(
      summariseComparison(["lola-health"], [1, 2, 3, 4].map(quarter))
        .providers[0],
    ).toMatchObject({ compared: 96, partsMissing: 0 });
    // Nothing compared at all is its own state, not a number of parts.
    expect(summariseComparison(["lola-health"], []).providers[0]).toMatchObject(
      { state: "not_compared", partsMissing: 0 },
    );
  });

  it("expects as many quarters as the sync makes", () => {
    const sync = readFileSync(
      "supabase/functions/mhc-shopify-sync/index.ts",
      "utf8",
    );
    expect(sync).toContain(`const LOLA_COMPARE_PARTS = ${LOLA_QUARTERS};`);
  });
});
