import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  or: [] as string[],
  not: [] as string[][],
  from: 0,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      calls.from++;
      const query = {
        select: () => query,
        eq: () => query,
        gt: () => query,
        not: (...filter: string[]) => {
          calls.not.push(filter);
          return query;
        },
        order: () => query,
        limit: () => query,
        range: () => query,
        in: () => query,
        ilike: () => query,
        // The search also reads which tests measure a biomarker of that name.
        filter: () => query,
        or: (filter: string) => {
          calls.or.push(filter);
          return query;
        },
        returns: () => query,
        then: (resolve: (value: { data: never[]; error: null }) => unknown) =>
          resolve({ data: [], error: null }),
      };
      return query;
    },
  },
}));

import { isSafeCategorySlug } from "./category-slug";
import { CompareService } from "@/services/CompareService";
import { TestQueryBuilder } from "@/services/queryBuilders/testQueryBuilder";
import { providersByCategoryQueryOptions } from "@/hooks/queries/useProvidersByTestType";
import { testsApi } from "@/api/supabase/tests.api";
import { recommendedTestsQueryOptions } from "@/hooks/queries/useRecommendedTests";

const INJECTION_PAYLOADS = [
  "heart,price.gt.0",
  "x%,is_active.eq.false",
  "heart)",
  "(heart",
  "and(price.gt.0)",
  "heart.health",
  "or=(price.gt.0)",
  "heart%",
  "%",
  "heart health",
  "Heart",
  "heart--health",
  "-heart",
  "heart-",
  "heart*",
  'heart"',
  "a".repeat(51),
  "",
];

describe("category slug guard", () => {
  beforeEach(() => {
    calls.or.length = 0;
    calls.not.length = 0;
    calls.from = 0;
  });

  it("accepts plain slugs of up to 50 characters", () => {
    for (const slug of [
      "heart",
      "womens-health",
      "vitamin-b12",
      "all",
      "a".repeat(50),
    ])
      expect(isSafeCategorySlug(slug)).toBe(true);
  });

  it("rejects every injection payload and non-string value", () => {
    for (const payload of INJECTION_PAYLOADS)
      expect(isSafeCategorySlug(payload), payload).toBe(false);
    expect(isSafeCategorySlug(null)).toBe(false);
    expect(isSafeCategorySlug(undefined)).toBe(false);
    expect(isSafeCategorySlug(["heart"])).toBe(false);
  });

  it("compare category query builds nothing for an unsafe category", () => {
    for (const payload of INJECTION_PAYLOADS.filter((p) => p !== ""))
      expect(TestQueryBuilder.buildCategoryQuery(payload), payload).toBeNull();
    expect(calls.from).toBe(0);
    expect(calls.or).toEqual([]);
  });

  it("compare category query only ever interpolates a safe slug", () => {
    expect(
      TestQueryBuilder.buildCategoryQuery("zz-unknown-topic"),
    ).not.toBeNull();
    expect(calls.or).toHaveLength(1);
    // Each column once: the name was searched for twice until 31/12/2026.
    expect(calls.or[0]?.split(",")).toEqual([
      "category.ilike.%zz-unknown-topic%",
      "canonical_category.ilike.%zz-unknown-topic%",
      "test_name.ilike.%zz-unknown-topic%",
      "description.ilike.%zz-unknown-topic%",
    ]);
    expect(calls.or[0]).not.toMatch(/[()]/);
  });

  it("category page query returns no rows without querying for an unsafe category", async () => {
    for (const payload of INJECTION_PAYLOADS) {
      const rows = await providersByCategoryQueryOptions(payload).queryFn();
      expect(rows, payload).toEqual([]);
    }
    expect(calls.from).toBe(0);
    expect(calls.or).toEqual([]);
  });

  it("recommended tests query returns no rows without querying for an unsafe category", async () => {
    // An empty category means no category filter, so it is not in this loop.
    for (const payload of INJECTION_PAYLOADS.filter((p) => p !== ""))
      expect(
        await recommendedTestsQueryOptions(payload).queryFn(),
        payload,
      ).toEqual([]);
    expect(calls.from).toBe(0);
    expect(calls.or).toEqual([]);
  });

  it("recommended tests keep one answer for each limit", () => {
    expect(recommendedTestsQueryOptions("heart", 4).queryKey).not.toEqual(
      recommendedTestsQueryOptions("heart", 8).queryKey,
    );
  });

  it("every search box strips what a filter cannot hold", async () => {
    const typed = 'iron",price.gt.0)*%\\';
    // Each answers: a read that threw inside would show here as an error.
    expect(await CompareService.searchTests(typed)).toEqual([]);
    expect(await testsApi.searchTests(typed)).toEqual({
      data: [],
      error: null,
    });
    // Nothing is found where a word starts, so each box looks anywhere too.
    const atWordStart = "test_name.imatch.\\miron[^a-z0-9]+price\\.gt\\.0";
    const anywhere = "test_name.ilike.%iron price.gt.0%";
    expect(calls.or.map((filter) => filter.split(",")[0])).toEqual([
      atWordStart,
      anywhere,
      atWordStart,
      anywhere,
    ]);
    for (const filter of calls.or) {
      expect(filter.split(",")).toHaveLength(4);
      expect(filter).not.toMatch(/["()*]/);
    }
  });

  it("a search of nothing but such characters matches nothing", async () => {
    expect(await CompareService.searchTests('(",%_')).toEqual([]);
    expect(await testsApi.searchTests('(",%')).toEqual({
      data: [],
      error: null,
    });
    expect(calls.from).toBe(0);
  });

  it("no code sanitises a filter value its own way", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return files(path);
        return /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path)
          ? [path]
          : [];
      });
    // A character class that strips a comma and a bracket is a sanitiser.
    const own = files("src")
      .filter((path) => path !== join("src", "lib", "search-term.ts"))
      .filter((path) =>
        /\.replace(?:All)?\(\s*\/\[(?=[^\]\n]*,)(?=[^\]\n]*\()[^\]\n]*\]\+?\/g/.test(
          readFileSync(path, "utf8"),
        ),
      );
    expect(own).toEqual([]);
  });

  it("category page query reads the page's own category, not words that contain it", async () => {
    await providersByCategoryQueryOptions("mens-health").queryFn();
    await providersByCategoryQueryOptions("thyroid").queryFn();
    expect(calls.or).toEqual([
      "canonical_category.in.(mens-health)",
      "canonical_category.in.(thyroid)",
    ]);
  });

  it("category page query matches nothing for a category with no page", async () => {
    expect(
      await providersByCategoryQueryOptions("zz-unknown-topic").queryFn(),
    ).toEqual([]);
    expect(calls.from).toBe(0);
  });

  it("a name is left out only where a word starts with it, so Female is not Male", async () => {
    expect(
      TestQueryBuilder.buildCategoryQuery("female-hormones"),
    ).not.toBeNull();
    await recommendedTestsQueryOptions("female-fertility").queryFn();
    expect(calls.not).toEqual(
      expect.arrayContaining([
        ["test_name", "imatch", "\\mmale"],
        ["test_name", "imatch", "\\msperm"],
      ]),
    );
    expect(calls.not.filter(([, operator]) => operator === "ilike")).toEqual(
      [],
    );
  });

  it("the hormone page also lists hormone panels held on the men's, women's and sports pages", () => {
    expect(TestQueryBuilder.buildCategoryQuery("hormones")).not.toBeNull();
    expect(calls.or[0]).toMatch(
      /^canonical_category\.in\.\(hormones\),and\(canonical_category\.in\.\(mens-health,womens-health,sports-performance\),or\(test_name\.ilike\.%hormone%,.*\)\)$/,
    );
  });
});
