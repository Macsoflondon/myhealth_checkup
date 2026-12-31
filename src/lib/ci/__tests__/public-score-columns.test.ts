import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Visitors may not read the old Trustpilot columns on provider_tests, so a
 * request for every column of that table fails for them. Pages name the
 * columns they use, and take scores from provider_ratings.
 */
const sources = (readdirSync("src", { recursive: true }) as string[])
  .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
  .map((name) => join("src", name))
  .filter((name) => name !== "src/integrations/supabase/types.ts");

// The star can stand anywhere in the list: "*", "id, *", "*, provider(name)".
const everyColumn =
  /from\(\s*["'`]provider_tests["'`][^)]*\)\s*\.select\(\s*(?:\)|(["'`])(?:(?!\1)[^(])*(?<![\w(])\*)/;
const embedded = /\bprovider_tests(?:!\w+)*\s*\((?:[^()"'`]*,)?\s*\*/;

describe("reads of provider_tests", () => {
  it("knows a request for every column however it is written", () => {
    for (const text of [
      'from("provider_tests").select()',
      'from("provider_tests")\n  .select("*")',
      'from("provider_tests").select("id, *")',
      'from("provider_tests").select(`\n  *, provider(name)`)',
      'from("provider_tests" as never).select("*")',
    ])
      expect(everyColumn.test(text), text).toBe(true);
    for (const text of ["provider_tests(*)", "provider_tests!fk(id, *)"])
      expect(embedded.test(text), text).toBe(true);
    for (const text of [
      'from("provider_tests").select("id, test_name")',
      'from("provider_tests").select("id, provider_metadata(*)")',
      'from("provider_tests").select("id").eq("a", "*")',
    ])
      expect(everyColumn.test(text) || embedded.test(text), text).toBe(false);
  });

  it("name their columns and never a private score column", () => {
    const offenders = sources.filter((name) => {
      const text = readFileSync(name, "utf8");
      return (
        everyColumn.test(text) ||
        embedded.test(text) ||
        /\btrustpilot_(?:rating|review_count|last_checked)\b/.test(text)
      );
    });
    expect(sources.length).toBeGreaterThan(500);
    expect(offenders).toEqual([]);
  });
});
