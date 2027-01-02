import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Live checks on the catalogue's category pages. They read public tables with
 * the anon key and change nothing. Without the two variables (local runs,
 * forks) the suite is skipped.
 *
 * The database keeps these rules itself since the migration *_category_rules_applied. This
 * suite is the outside check that production still does.
 */
const url = process.env["VITE_SUPABASE_URL"];
const key = process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];

interface Page {
  slug: string;
  label: string;
}

/** What production allowed before category_pages existed. */
const BEFORE_THE_TABLE = [
  "allergy-testing",
  "antibody",
  "cancer-screening",
  "diabetes",
  "fertility",
  "general-health",
  "genetic-testing",
  "gut",
  "heart",
  "hormones",
  "kidney-health",
  "liver",
  "mens-health",
  "sexual-health",
  "sports-performance",
  "thyroid",
  "vitamins",
  "womens-health",
];

/** These tests read the live database over the network. */
const LIVE_TIMEOUT_MS = 60_000;

describe.skipIf(!url || !key)(
  "provider_tests category pages (live)",
  { timeout: LIVE_TIMEOUT_MS },
  () => {
    const supabase = createClient(url ?? "http://localhost", key ?? "-");
    /** Null while the migration that adds the table is not applied yet. */
    let pages: Page[] | null = null;

    beforeAll(async () => {
      const { data, error } = await supabase
        .from("category_pages")
        .select("slug, label");
      // PGRST205: PostgREST knows no such table.
      if (error && error.code !== "PGRST205") throw error;
      pages = error ? null : (data as Page[]);
      if (!pages)
        console.warn(
          "category_pages is not on production yet: basic checks only",
        );
    }, LIVE_TIMEOUT_MS);

    const listed = (columns: string) =>
      supabase
        .from("provider_tests")
        .select(columns, { count: "exact" })
        .eq("is_active", true);

    it("every listed test has a category", async () => {
      const { data, error, count } = await listed("id,provider_id,test_name")
        .is("canonical_category", null)
        .limit(20);
      expect(error).toBeNull();
      expect({ count, rows: data }).toEqual({ count: 0, rows: [] });
    });

    it("every category is one a page lists", async () => {
      const allowed = pages?.map((page) => page.slug) ?? BEFORE_THE_TABLE;
      expect(allowed.length).toBeGreaterThan(0);
      const { data, error, count } = await listed(
        "id,provider_id,test_name,canonical_category",
      )
        .not("canonical_category", "in", `(${allowed.join(",")})`)
        .limit(20);
      expect(error).toBeNull();
      expect({ count, rows: data }).toEqual({ count: 0, rows: [] });
    });

    // One request for each page, sent together: in turn they took over five
    // seconds from GitHub and the check timed out without an answer.
    it("the label on each card names the page the test is on", async () => {
      const answers = await Promise.all(
        (pages ?? []).map(async ({ slug, label }) => {
          const { data, error, count } = await listed("id,test_name,category")
            .eq("canonical_category", slug)
            .or(`category.is.null,category.neq."${label}"`)
            .limit(20);
          return { slug, error, count, rows: data };
        }),
      );
      for (const answer of answers)
        expect(answer).toEqual({
          slug: answer.slug,
          error: null,
          count: 0,
          rows: [],
        });
    });

    it("every section rule points at a page that exists", async () => {
      if (!pages) return;
      const { data, error } = await supabase
        .from("provider_section_category_map")
        .select("provider_id,source_section,canonical_category")
        .not(
          "canonical_category",
          "in",
          `(${pages.map((page) => page.slug).join(",")})`,
        );
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });
  },
);
