import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AT_HOME_SECTIONS } from "@/config/atHomeSections";
import { SUBCATEGORY_MAP } from "@/config/subcategoryMap";
import {
  SLUG_TO_CANONICAL_CATEGORIES,
  SLUG_TO_DB_CATEGORIES,
  SLUG_TO_NAME_FILTER,
  categoryListingFilter,
  excludedNamePattern,
  viewCategory,
} from "@/constants/categories";
import { getCategoryContent } from "@/data/categoryContent";
import { COMPARE_PANELS } from "@/lib/comparePanels";
import { LISTING_CATEGORIES } from "@/services/public-listing-prefetch";

/**
 * The database says which categories exist (category_pages) and which test is
 * on which (test_category_decisions). These tests hold the site and the
 * review's own list to it, so a page cannot be promised that lists nothing.
 */
const MIGRATIONS = "supabase/migrations";
const files = readdirSync(MIGRATIONS).sort();
const readMigration = (file: string) =>
  readFileSync(join(MIGRATIONS, file), "utf8");
const migration = readMigration(
  files.find((file) =>
    file.endsWith("_category_pages_and_confirmed_tests.sql"),
  ) ?? "",
);

const sqlStrings = (line: string): string[] =>
  [...line.matchAll(/'((?:[^']|'')*)'/g)].map((m) =>
    (m[1] ?? "").replace(/''/g, "'"),
  );
const rowsBetween = (start: string, end: string): string[][] =>
  migration
    .slice(migration.indexOf(start) + start.length)
    .split(end)[0]!
    .split("\n")
    .filter((line) => /^ {2}\('/.test(line))
    .map(sqlStrings);

const pages = rowsBetween(
  "insert into public.category_pages (slug, label, page_path) values",
  "on conflict",
).map(([slug, label, path]) => ({ slug: slug!, label: label!, path: path! }));
const slugs = pages.map((page) => page.slug);

/** Reads the small CSV the review wrote: quoted fields, no line breaks inside. */
const csv = readFileSync(
  "docs/qa/test-category-decisions-2026-12-29.csv",
  "utf8",
)
  .trim()
  .split("\n")
  .slice(1)
  .map((line) =>
    [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) =>
      m[1] === undefined ? (m[2] ?? "") : m[1].replace(/""/g, '"'),
    ),
  );

describe("category pages", () => {
  it("reads the 17 pages from the migration", () => {
    expect(pages).toHaveLength(17);
    expect(new Set(slugs).size).toBe(17);
  });

  it("the site only names categories that exist", () => {
    const named = [
      ...Object.values(SLUG_TO_CANONICAL_CATEGORIES).flat(),
      ...Object.values(SLUG_TO_NAME_FILTER).flatMap((f) => f.canonicals ?? []),
      ...AT_HOME_SECTIONS.flatMap((section) => section.categories),
      ...Object.values(SUBCATEGORY_MAP)
        .flat()
        .flatMap((sub) => [
          ...(sub.siblingCategories ?? []),
          ...(sub.wholeCategories ?? []),
        ]),
      ...Object.values(LISTING_CATEGORIES).filter((c) => c !== "wellness"),
    ];
    expect([...new Set(named)].filter((c) => !slugs.includes(c))).toEqual([]);
  });

  it("each page lists every test of its category", () => {
    for (const { slug, path } of pages) {
      const [route, query] = path.split("?");
      const params = new URLSearchParams(query);
      if (route === "/compare") {
        expect(
          SLUG_TO_CANONICAL_CATEGORIES[params.get("category")!],
          path,
        ).toContain(slug);
      } else if (params.has("subcategory")) {
        const sub = SUBCATEGORY_MAP["wellness"]!.find(
          (s) => s.slug === params.get("subcategory"),
        );
        expect(sub?.siblingCategories, path).toContain(slug);
        expect(sub?.wholeCategories, path).toContain(slug);
      } else if (route === "/wellness") {
        expect(slug).toBe("general-health");
      } else if (LISTING_CATEGORIES[route!]) {
        expect(LISTING_CATEGORIES[route!], path).toBe(slug);
      } else {
        const landing = getCategoryContent(route!.replace("/tests/", ""));
        expect(
          SLUG_TO_CANONICAL_CATEGORIES[landing?.slug ?? ""],
          path,
        ).toContain(slug);
      }
    }
  });

  it("each category can be compared and has a home kit section", () => {
    for (const slug of slugs) {
      expect(categoryListingFilter(slug), slug).toContain(
        `canonical_category.in.(${slug})`,
      );
      expect(
        AT_HOME_SECTIONS.some((section) => section.categories.includes(slug)),
        slug,
      ).toBe(true);
    }
  });

  it("each label is one the site can turn back into its category", () => {
    const known = Object.values(SLUG_TO_DB_CATEGORIES).flat();
    for (const { label } of pages) expect(known).toContain(label);
  });

  it("the listing view's own spelling of each category is the one the site asks for", () => {
    const view = files
      .map(readMigration)
      .filter((sql) => sql.includes("as category_primary"))
      .at(-1)!;
    const cases = view
      .slice(0, view.indexOf("end as category_primary"))
      .split("case lower(coalesce(canonical_category, ''))")
      .at(-1)!;
    const renamed = Object.fromEntries(
      [...cases.matchAll(/when '([^']+)' then '([^']+)'/g)].map((m) => [
        m[1],
        m[2],
      ]),
    );
    expect(renamed["gut"]).toBe("gut-health");
    for (const slug of slugs)
      expect(viewCategory(slug)).toBe(renamed[slug] ?? slug);
    const spelled = slugs.map(viewCategory);
    for (const [name, panel] of Object.entries(COMPARE_PANELS))
      for (const canonical of panel.canonicals ?? [])
        expect(spelled, name).toContain(canonical);
  });

  it("the women's and men's addresses list the tests named for them, and only those", () => {
    const found = (name: string, words: readonly string[]) =>
      words.some((word) => name.toLowerCase().includes(word));
    // Postgres \m (start of a word) is \b before a letter in JavaScript.
    const left = (name: string, words: readonly string[] = []) =>
      words.some((word) =>
        new RegExp(excludedNamePattern(word).replace("\\m", "\\b"), "i").test(
          name,
        ),
      );
    const listed = (address: string): string[] => {
      const filter = SLUG_TO_NAME_FILTER[address]!;
      return csv
        .filter(
          ([, , name, , after]) =>
            filter.canonicals!.includes(after!) &&
            found(name!, filter.includeNames) &&
            !left(name!, filter.excludeNames),
        )
        .map(([, , name]) => name!);
    };
    const named = (pattern: RegExp) =>
      csv.map(([, , name]) => name!).filter((name) => pattern.test(name));

    for (const [address, own, other] of [
      ["female-hormones", /\bfemale hormone/i, /\bmale\b/i],
      ["female-hormone-tests", /\bfemale hormone/i, /\bmale\b/i],
      ["female-fertility", /\bfemale fertility/i, /\bmale\b/i],
      ["female-fertility-tests", /\bfemale fertility/i, /\bmale\b/i],
      ["male-hormones", /\bmale hormone/i, /\bfemale\b/i],
      ["male-fertility", /\bmale fertility/i, /\bfemale\b/i],
    ] as const) {
      const tests = listed(address);
      expect(named(own).length, address).toBeGreaterThan(1);
      expect(tests, address).toEqual(expect.arrayContaining(named(own)));
      expect(
        tests.filter((name) => other.test(name)),
        address,
      ).toEqual([]);
    }
  });

  it("the confirmed tests are exactly the reviewed list", () => {
    const decided = rowsBetween("from (values", ") as v (");
    expect(csv).toHaveLength(765);
    expect(
      csv.map(([provider, key, name, , after, reason]) => [
        provider,
        key,
        after,
        reason,
        name,
      ]),
    ).toEqual(decided);
    expect(new Set(decided.map(([p, key]) => `${p}${key}`)).size).toBe(765);
    expect(decided.filter((row) => !slugs.includes(row[2]!))).toEqual([]);
  });
});
