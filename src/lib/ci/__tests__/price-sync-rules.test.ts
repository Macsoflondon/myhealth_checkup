import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Rules the six live price syncs share. Each was broken in one of them. */
const ROOT = process.cwd();
const SYNCS = [
  "mhc-lml-scrape",
  "mhc-medichecks-sync",
  "mhc-page-scrape",
  "mhc-randox-scrape",
  "mhc-shopify-rich-sync",
  "mhc-shopify-sync",
];
/** EDGE's sync writes through provider-upsert.ts and is tested on its own. */
const OTHERS = ["mhc-edge-sync"];
const FUNCTIONS = join(ROOT, "supabase/functions");
const read = (file: string) => readFileSync(join(FUNCTIONS, file), "utf8");
const source = Object.fromEntries(
  SYNCS.map((name) => [name, read(`${name}/index.ts`)]),
);

describe("the live price syncs", () => {
  it("are all covered here", () => {
    const folders = readdirSync(FUNCTIONS).filter((name) =>
      name.startsWith("mhc-"),
    );
    expect([...SYNCS, ...OTHERS].sort()).toEqual(folders.sort());
  });

  it.each(SYNCS)("%s answers a refused call through syncRefusal", (name) => {
    // It answers 503 when Vault cannot be read. A 401 there would send an
    // alert that says "unauthorised" for our own fault.
    expect(source[name]).toContain("syncRefusal(auth)");
    expect(source[name]).not.toMatch(/(?:status: |, )401\b/);
  });

  it.each(SYNCS)("%s gives the one name that says how to reach us", (name) => {
    expect(source[name]).toContain("SYNC_USER_AGENT");
    expect(source[name]).not.toMatch(/myhealthcheckup-[a-z-]+\/\d/);
  });

  it.each(OTHERS)("%s keeps its own name, on purpose", (name) => {
    // EDGE has refused us before, and this is the name it accepts. A new one can
    // only be tried by a live request, so it stays (decided 31/12/2026).
    expect(read(`${name}/index.ts`)).toContain(
      "myhealthcheckup-sync/1.0; +https://myhealthcheckup.co.uk",
    );
  });

  it.each(SYNCS)("%s never reads the catalogue with its own limit", (name) => {
    expect(source[name]).not.toMatch(/\.limit\(\s*[\d_]{4,}\s*\)/);
  });

  it("reads robots.txt before a feed or a page", () => {
    expect(read("_shared/scrape/store-sync.ts")).toContain("robotsGate(");
    expect(read("_shared/scrape/page-fetch.ts")).toContain("robotsGate(");
    for (const name of [
      "mhc-page-scrape",
      "mhc-lml-scrape",
      "mhc-randox-scrape",
      "mhc-shopify-sync",
    ])
      expect(source[name], name).toContain("pageReader(");
    for (const name of OTHERS)
      expect(read(`${name}/index.ts`), name).toContain("robotsGate(");
  });
});

describe("a failure is answered in our own words", () => {
  // An error's own text can name a table, a host or a file. It goes to the
  // function log, or is thrown to a handler that answers a fixed sentence.
  const LOGGED =
    /(?:console\.(?:error|warn)|throw new Error)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g;
  const OWN_WORDS =
    /\b\w*(?:[eE]rr(?:or)?|\be)\??\.(?:message|stack)\b|getErrorMessage\(|String\((?:e|err|error)\)/;
  const FILES = [
    ...[...SYNCS, ...OTHERS].map((name) => `${name}/index.ts`),
    "randox-kit-images/index.ts",
    "blog-aggregate/index.ts",
    "promote-provider-tests/index.ts",
    "scraper-health-check/index.ts",
    // The fourteen old price functions. They are switched off, and deployed.
    ...[
      "apify-ingest",
      "apify-scrape-provider",
      "clinilabs-scraper",
      "goodbody-scraper",
      "lola-health-scraper",
      "london-health-scraper",
      "medical-diagnosis-scraper",
      "medichecks-firecrawl",
      "purge-and-rescrape",
      "randox-scraper",
      "run-all-scrapers",
      "scrape-london-lab",
      "sync-apify-data",
      "trigger-all-scrapers",
    ].map((name) => `${name}/index.ts`),
    "purge-and-rescrape/hide.ts",
    ...[
      "applyProviderRows",
      "history",
      "medichecks-page",
      "runs",
      "upsertWithProvenance",
      "listing-writes",
      "lola-page-sync",
      "removals",
      "shopify-feed",
      "store-sync",
      "stored-changes",
    ].map((name) => `_shared/scrape/${name}.ts`),
  ];

  it("finds an error's text that is not logged", () => {
    const left = (code: string) => OWN_WORDS.test(code.replace(LOGGED, ""));
    expect(left("outcome.noSource(getErrorMessage(e));")).toBe(true);
    expect(left("message: `not written: ${error.message}`,")).toBe(true);
    expect(left('console.error("x", getErrorMessage(e));')).toBe(false);
  });

  it.each(FILES)("%s", (file) => {
    expect(read(file).replace(LOGGED, "")).not.toMatch(OWN_WORDS);
  });
});

describe("a sentence for the owner holds no status code and no provider id", () => {
  // These reach the alert email and Crux Control: say what happened, and log the
  // code. The old functions answer an engineer who calls them by hand.
  const LOGGED =
    /console\.(?:error|warn|log)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g;
  const FILES = [
    ...[...SYNCS, ...OTHERS].map((name) => `${name}/index.ts`),
    "scraper-health-check/index.ts",
    "scraper-health-check/rules.ts",
    "scrape-popular-tests/index.ts",
    "_shared/provider-upsert.ts",
    ...[
      "listing-image",
      "listing-writes",
      "lola-page-sync",
      "run-outcome",
      "shopify-feed",
      "store-sync",
    ].map((name) => `_shared/scrape/${name}.ts`),
  ];
  it.each(FILES)("%s", (file) => {
    const code = read(file).replace(LOGGED, "");
    expect(code).not.toMatch(/`[^`]*(?:HTTP|answered) \$\{/);
    expect(code).not.toMatch(
      /`\$\{(?:\w+\.)?(?:provider|providerId|provider_id)\}[: ]/,
    );
  });
});

describe("Medichecks' feed pages", () => {
  it("the last page is the same for the sync, the jobs and the copies", () => {
    const last = Number(
      /LAST_PAGE = (\d+);/.exec(source["mhc-medichecks-sync"] ?? "")?.[1],
    );
    const migration = (name: string) =>
      readFileSync(join(ROOT, "supabase/migrations", name), "utf8");
    const jobs = [
      ...migration("20261127031202_mhc_sync_secret_in_header.sql").matchAll(
        /mhc-medichecks-sync\?page=(\d+)/g,
      ),
    ].map((match) => Number(match[1]));
    const list = migration("20261228103300_price_sync_one_feed_page_list.sql");
    const copies = [
      ...list.matchAll(
        /https:\/\/www\.medichecks\.com\/products\.json\?limit=250&page=(\d+)/g,
      ),
    ].map((match) => Number(match[1]));
    expect(Math.max(...jobs)).toBe(last);
    expect(Math.max(...copies)).toBe(last);
  });
});
