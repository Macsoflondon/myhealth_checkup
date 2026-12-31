import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * What a live price sync stores about a test is what the provider's page or
 * feed states. A biomarker list or a result time typed into our code goes out
 * of date, and nothing on the page shows that it did: Lola's add-ons all
 * showed "2 working days", which no page stated.
 */
const FUNCTIONS = join(process.cwd(), "supabase/functions");
const SYNCS = readdirSync(FUNCTIONS).filter((name) => name.startsWith("mhc-"));

/** Every file a sync loads, through its relative imports. */
function loaded(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry) || !existsSync(entry)) return seen;
  seen.add(entry);
  const source = readFileSync(entry, "utf8");
  for (const [, path] of source.matchAll(
    /(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g,
  ))
    loaded(join(dirname(entry), path ?? ""), seen);
  return seen;
}

const files = SYNCS.flatMap((sync) =>
  [...loaded(join(FUNCTIONS, sync, "index.ts"))].map((file) => ({
    sync,
    file: relative(FUNCTIONS, file),
  })),
);

/** A constant that holds biomarker lists, or a result time to fall back on. */
const TYPED =
  /\bconst\s+(?:[A-Z0-9_]*(?:PANEL_BIOMARKERS|_\d+_BIOMARKERS|DEFAULT_TURNAROUND|TURNAROUND_RULES))\b/;

/** The same facts written straight into a row, under any name. */
const TYPED_IN_A_ROW =
  /\b(?:turnaround\w*|result_time\w*|results_time\w*)["']?\s*[:=](?!=)[^;\n]{0,60}?["'`]\s*(?:within |up to )?\d+[^"'`\n]*(?:day|hour|week)|\bbiomarkers?_list["']?\s*[:=](?!=)\s*\[\s*["'`]/i;

describe("no live price sync loads a typed fact", () => {
  it("reads every sync and what it imports", () => {
    expect(SYNCS.length).toBeGreaterThanOrEqual(7);
    const names = files.map(({ file }) => file);
    for (const file of [
      "_shared/scrape/lola-page-sync.ts",
      "_shared/scrape/lola-catalogue.ts",
      "_shared/scrape/store-products.ts",
      "mhc-edge-sync/index.ts",
    ])
      expect(names).toContain(file);
  });

  it("imports only its own folder and the shared one", () => {
    expect(
      files.filter(
        ({ sync, file }) =>
          !file.startsWith("_shared/") && !file.startsWith(`${sync}/`),
      ),
    ).toEqual([]);
  });

  it("holds no typed biomarker list and no default result time", () => {
    expect(
      files.filter(({ file }) =>
        TYPED.test(readFileSync(join(FUNCTIONS, file), "utf8")),
      ),
    ).toEqual([]);
    expect(
      files
        .filter(({ file }) =>
          TYPED_IN_A_ROW.test(readFileSync(join(FUNCTIONS, file), "utf8")),
        )
        .map(({ file }) => file),
    ).toEqual([]);
    for (const row of [
      'const t = { turnaround_text: read() ?? "2 working days" };',
      'row.biomarkers_list = ["TSH"];',
    ])
      expect(TYPED_IN_A_ROW.test(row), row).toBe(true);
    // The switched-off function still has both, which proves the pattern.
    expect(
      TYPED.test(
        readFileSync(
          join(FUNCTIONS, "lola-health-scraper/typed-facts.ts"),
          "utf8",
        ),
      ),
    ).toBe(true);
  });
});
