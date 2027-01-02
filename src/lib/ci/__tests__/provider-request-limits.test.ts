import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A provider that never answers must not hold a sync until the platform ends
 * it, because the run then leaves no result. Every request the price syncs
 * send carries its own time limit.
 */
const FUNCTIONS = join(process.cwd(), "supabase/functions");
const FOLDERS = [
  "_shared/scrape",
  "blog-aggregate",
  // The kept old price functions (_shared/legacy-gate.ts) and their helpers.
  "lola-health-scraper",
  "goodbody-scraper",
  "randox-scraper",
  "clinilabs-scraper",
  "london-health-scraper",
  "medical-diagnosis-scraper",
  "scrape-london-lab",
  "medichecks-firecrawl",
  "apify-scrape-provider",
  "apify-ingest",
  "run-all-scrapers",
  "purge-and-rescrape",
  "sync-apify-data",
  "trigger-all-scrapers",
  "randox-kit-images",
  ...readdirSync(FUNCTIONS).filter((name) => name.startsWith("mhc-")),
];

/** The arguments of each fetch() call in a source file. */
function requests(source: string): string[] {
  return [...source.matchAll(/\bfetch(?:Fn|Impl|er)?\(/g)].map((match) => {
    const start = match.index + match[0].length;
    let depth = 1;
    let end = start;
    while (depth > 0 && end < source.length) {
      if (source[end] === "(") depth++;
      if (source[end] === ")") depth--;
      end++;
    }
    return source.slice(start, end - 1);
  });
}

const FILES = [
  "_shared/firecrawl-helpers.ts",
  ...FOLDERS.flatMap((folder) =>
    readdirSync(join(FUNCTIONS, folder), { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .map((name) => join(folder, name)),
  ),
];

const found = FILES.flatMap((file) => {
  // Comments mention fetch() too.
  const source = readFileSync(join(FUNCTIONS, file), "utf8").replace(
    /^\s*(?:\/\/|\*).*$/gm,
    "",
  );
  return requests(source).map((text) => ({ file, text }));
});

describe("requests the price syncs send", () => {
  it("finds the known ones", () => {
    const files = new Set(found.map(({ file }) => file));
    for (const file of [
      "_shared/scrape/page-fetch.ts",
      "_shared/scrape/shopify-feed.ts",
      "_shared/scrape/listing-image.ts",
      // Every live sync reads robots.txt first. Lola's pages go through page-fetch.
      "_shared/scrape/robots.ts",
      "mhc-edge-sync/index.ts",
      "blog-aggregate/index.ts",
      "run-all-scrapers/index.ts",
      "_shared/firecrawl-helpers.ts",
    ])
      expect(files).toContain(file);
  });

  it("all have a time limit", () => {
    expect(
      found
        .filter(({ text }) => !text.includes("AbortSignal.timeout("))
        .map(({ file, text }) => `${file}: fetch(${text.slice(0, 60)})`),
    ).toEqual([]);
  });
});
