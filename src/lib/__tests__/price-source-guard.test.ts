import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Displayed prices must come from unified_provider_tests via viewPricing.ts,
 * and must name the collection route they buy (collection-routes.ts). This
 * guard fails if src/ reads a raw total or route cost from provider_tests
 * again, does fee arithmetic outside the helper, or prints a price of its own.
 */
const ROOT = join(process.cwd(), "src");
const ALLOWED = new Set([
  "lib/viewPricing.ts",
  "lib/collection-routes.ts",
  "integrations/supabase/types.ts",
  // Column list for the admin-only raw catalogue export. Nothing here is a
  // displayed price: the file is downloaded as stored.
  "lib/admin/control-data.ts",
]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : files(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

/** What stands between two amounts that are added: "?? 0", brackets, "row.". */
const ADDED = "[\\s)?0]{0,8}\\+\\s*\\(?(?:Number\\()?\\(?(?:\\w+\\??\\.)?";
const FEE = "(?:clinic|collection|phlebotomy|review|clinical_?review)_?fee";
const FEE_ADDED = new RegExp(
  `price${ADDED}${FEE}|${FEE}${ADDED}\\w*price`,
  "i",
);
const FORBIDDEN: Array<[string, RegExp]> = [
  [
    "raw route cost",
    /clinic_phlebotomy_cost|home_phlebotomy_cost|home_phlebotomy_option/,
  ],
  [
    // provider_tests.base_price is the sync's copy of the price. A page that
    // falls back to it shows a price the view did not give.
    "second price column",
    /\bbase_price\b/,
  ],
  ["fee arithmetic", FEE_ADDED],
];

describe("price source guard", () => {
  it("knows a fee added to a price, by either name and in either order", () => {
    for (const sum of [
      "price + clinicFee",
      "test.price + test.collection_fee",
      "(row.price ?? 0) + (row.collection_fee ?? 0)",
      "clinical_review_fee + base.price",
      "Number(price) + Number(collectionFee)",
    ])
      expect(FEE_ADDED.test(sum), sum).toBe(true);
    expect(FEE_ADDED.test("price, collection_fee")).toBe(false);
  });

  it("no raw route costs, second price column or clinic fee arithmetic outside the two helpers", () => {
    const hits: string[] = [];
    for (const f of files(ROOT)) {
      const rel = relative(ROOT, f);
      if (ALLOWED.has(rel)) continue;
      const src = readFileSync(f, "utf8");
      for (const [label, re] of FORBIDDEN)
        if (re.test(src)) hits.push(`${rel}: ${label}`);
    }
    expect(hits).toEqual([]);
  });

  it("provider_tests selects never pull total_expected_cost", () => {
    const hits: string[] = [];
    for (const f of files(ROOT)) {
      const rel = relative(ROOT, f);
      if (ALLOWED.has(rel)) continue;
      const src = readFileSync(f, "utf8");
      const re = /from\("provider_tests"\)\s*\.select\(\s*([`"'])([\s\S]*?)\1/g;
      for (const m of src.matchAll(re)) {
        if (/total_expected_cost|collection_fee|collection_options/.test(m[2]))
          hits.push(rel);
      }
    }
    expect(hits).toEqual([]);
  });

  // Files that print an amount in pounds next to something other than the
  // whole price of a test. Every other file must take its price text from
  // priceHeadline() or routePriceText(), which carry the route.
  const OWN_AMOUNTS: Record<string, string> = {
    "lib/collection-routes.ts": "the helper itself",
    "lib/comparisonFormat.ts": "fee and review formatters",
    "lib/seo/structured-data.ts":
      "search engine offer, whose description names the route",
    "lib/os/format.ts": "dashboard revenue",
    "components/compare/GroupedTestsTable.tsx":
      "price range of a group of headline prices",
    "components/templates/ProviderTestDetailTemplate.tsx":
      "the test price before and after a discount, and the review fee",
    "components/providers/ProviderRatingBadge.tsx": "a rating, not a price",
    "components/ai/RecommendationEngine.tsx": "lowest headline price",
    "services/educational-test-catalogue.ts":
      "the test price, which the guide labels as such",
    "components/dashboard/TestResultUploader.tsx": "a file size",
    "pages/ProviderComparisonPage.tsx":
      "range and average, labelled as each test with its cheapest collection",
  };

  // `£${price}`, £{price}, a pound sign joined to a value or in a tag of its
  // own, and the browser's own money format.
  const printsAnAmount = (src: string): boolean =>
    /(?:£|&pound;|\\u00a3)(?:\$\{|\{|<)|["'`]£["'`] ?\+/.test(src) ||
    /\bprice\w*\.toFixed\(/.test(src) ||
    /\bcurrency:\s*["']GBP["']/.test(src);

  it("knows an amount however it is printed", () => {
    for (const src of [
      "`£${price}`",
      "<b>£{price}</b>",
      "<b>£<span>{price}</span></b>",
      "&pound;{price}",
      "price.toFixed(2)",
      'new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" })',
    ])
      expect(printsAnAmount(src), src).toBe(true);
    expect(printsAnAmount("priceHeadline(test).text")).toBe(false);
  });

  it("no other file prints a price without its collection route", () => {
    const hits = files(ROOT)
      .map((f) => [relative(ROOT, f), readFileSync(f, "utf8")] as const)
      .filter(
        ([rel, src]) =>
          !(rel in OWN_AMOUNTS) &&
          !/^(components\/(control|admin)|pages\/Admin|lib\/(admin|mcp|testFinder)|data\/)/.test(
            rel,
          ) &&
          printsAnAmount(src),
      )
      .map(([rel]) => rel);
    expect(hits).toEqual([]);
  });

  it("every exemption still exists and still prints an amount", () => {
    const stale = Object.keys(OWN_AMOUNTS).filter((rel) => {
      const path = join(ROOT, rel);
      return (
        !existsSync(path) ||
        !/£|toFixed\(|"GBP"/.test(readFileSync(path, "utf8"))
      );
    });
    expect(stale).toEqual([]);
  });

  it("no cast hides a missing collection route from the type checker", () => {
    const hits = files(ROOT)
      .filter((f) =>
        /as unknown as (UniversalTestData|CategoryTestItem|CompareTestData|ProviderTestCardData|SearchTestRow)\b/.test(
          readFileSync(f, "utf8"),
        ),
      )
      .map((f) => relative(ROOT, f));
    expect(hits).toEqual([]);
  });
});
