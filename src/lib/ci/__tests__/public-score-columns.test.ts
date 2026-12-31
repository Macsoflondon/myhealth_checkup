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

const everyColumn =
  /from\(\s*["'`]provider_tests["'`]\s*\)\s*\.select\(\s*(?:\)|["'`]\s*\*)/;
const embedded = /\bprovider_tests(?:!\w+)?\s*\(\s*\*/;

describe("reads of provider_tests", () => {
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
