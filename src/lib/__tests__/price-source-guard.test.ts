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

const FORBIDDEN: Array<[string, RegExp]> = [
  [
    "raw route cost",
    /clinic_phlebotomy_cost|home_phlebotomy_cost|home_phlebotomy_option/,
  ],
  [
    "clinic fee arithmetic",
    /price\s*\+\s*(clinicFee|clinic_fee)|(clinicFee|clinic_fee)\s*\+\s*\w*price/i,
  ],
];

describe("price source guard", () => {
  it("no raw route costs or clinic fee arithmetic outside the two helpers", () => {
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
    "lib/utils.ts": "general price formatter",
    "lib/seo.ts": "page titles built from a given price",
    "components/seo/TestStructuredData.tsx":
      "search engine markup for sample pages, not used by any route",
    "lib/seo/structured-data.ts":
      "search engine offer, whose description names the route",
    "lib/os/format.ts": "dashboard revenue",
    "components/compare/GroupedTestsTable.tsx":
      "price range of a group of headline prices",
    "components/compare/ProviderComparisonTable.tsx":
      "the test price column, beside the price by route",
    "components/templates/ProviderTestDetailTemplate.tsx":
      "the test price before and after a discount, and the review fee",
    "components/providers/ProviderRatingBadge.tsx": "a rating, not a price",
    "components/ai/RecommendationEngine.tsx": "lowest headline price",
    "components/ai/HiddenGapDetector.tsx":
      "labelled as the test only, before collection",
    "components/assistant/site-assistant-panel.tsx":
      "whole price with its route from the assistant tool",
    "components/dashboard/TestResultUploader.tsx": "a file size",
    "pages/ProviderComparisonPage.tsx":
      "range and average, labelled as each test with its cheapest collection",
    "pages/MedichecksTestsCatalogPage.tsx": "price filter limits",
  };

  it("no other file prints a price without its collection route", () => {
    const hits = files(ROOT)
      .map((f) => [relative(ROOT, f), readFileSync(f, "utf8")] as const)
      .filter(
        ([rel, src]) =>
          !(rel in OWN_AMOUNTS) &&
          !/^(components\/(control|admin)|pages\/Admin|lib\/(admin|mcp|testFinder)|data\/)/.test(
            rel,
          ) &&
          // `£${price}`, £{price} or a pound sign joined to a value.
          (/£\$\{|£\{|"£" ?\+/.test(src) || /\bprice\w*\.toFixed\(/.test(src)),
      )
      .map(([rel]) => rel);
    expect(hits).toEqual([]);
  });

  it("every exemption still exists and still prints an amount", () => {
    const stale = Object.keys(OWN_AMOUNTS).filter((rel) => {
      const path = join(ROOT, rel);
      return (
        !existsSync(path) || !/£|toFixed\(/.test(readFileSync(path, "utf8"))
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
