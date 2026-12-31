import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A test its provider has sold out (unified_provider_tests.in_stock is
 * false) shows "Sold out at the provider", offers no booking link and is
 * never a "cheapest" pick. Stock that is true or not known changes nothing.
 *
 * Four listed tests were sold out on 30/12/2026 and every surface offered
 * them with a Book button.
 */
const ROOT = process.cwd();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "__tests__" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)
      ? [relative(ROOT, path).replaceAll("\\", "/")]
      : [];
  });
}

const files = sourceFiles(join(ROOT, "src"));
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("sold-out tests", () => {
  it("every file that decides a booking link asks whether the test is sold out", () => {
    // canBookDirect() and openAffiliateUrl() are the two ways a public
    // screen turns a test into a link to the provider's page.
    const deciding = files.filter(
      (file) =>
        /\bcanBookDirect\(|\bopenAffiliateUrl\(/.test(read(file)) &&
        !file.startsWith("src/lib/"),
    );
    // Seven until 31/12/2026, when the home page's second details dialog went.
    expect(deciding.length).toBeGreaterThanOrEqual(6);
    expect(
      deciding.filter((file) => !/useSoldOutTests\(\)/.test(read(file))),
    ).toEqual([]);
  });

  it("every service that picks a cheapest or recommended test leaves sold-out tests out", () => {
    const ranking = [
      "src/services/blood-tests-hub.ts",
      "src/services/homepage-comparison-service.ts",
      "src/services/educational-test-catalogue.ts",
      "src/services/CompareService.ts",
      "src/hooks/queries/useRecommendedTests.ts",
      "src/lib/assistant/test-search.server.ts",
      "src/services/homepage-test-showcase.ts",
    ];
    expect(
      ranking.filter(
        (file) => !/withoutSoldOut\(|soldOutTestIdSet\(/.test(read(file)),
      ),
    ).toEqual([]);
  });

  it("the awards and lowest-price marks in the tables skip a sold-out test", () => {
    for (const file of [
      "src/hooks/useEnhancedComparison.ts",
      "src/components/compare/TestProviderPriceTable.tsx",
      "src/components/compare/GroupedTestsTable.tsx",
      "src/components/compare/ProviderComparisonTable.tsx",
      "src/pages/ProviderComparisonPage.tsx",
    ])
      expect(read(file), file).toMatch(/isSoldOut\(/);
  });

  it("a list sorted by price ends with the sold-out tests, and no page data calls one in stock", () => {
    for (const file of [
      "src/hooks/queries/useCompareTestsData.ts",
      "src/components/category/CategoryPageLayout.tsx",
    ])
      expect(read(file), file).toMatch(/soldOutLast\(/);
    // One place words an offer's stock, from true, false or not known
    // (offerAvailability). The hidden gap detector's offer is its own free
    // tool, and it states no stock.
    expect(
      files.filter((file) =>
        /schema\.org\/(?:InStock|SoldOut)/.test(read(file)),
      ),
    ).toEqual([]);
    for (const file of files.filter((name) =>
      /"@type": "Offer"/.test(read(name)),
    ))
      if (file !== "src/pages/HiddenGapDetectorPage.tsx")
        expect(read(file), file).toMatch(/offerAvailability\(/);
  });

  it("the stock list is read apart from the prices, so a missing column cannot take the prices down", () => {
    // The price read (viewPricing) feeds every page. If it also selected
    // in_stock, a database that lacks the column would answer every price
    // read with an error.
    expect(read("src/lib/viewPricing.ts")).not.toMatch(/in_stock/);
    expect(read("src/services/sold-out-tests.ts")).toMatch(
      /\.eq\("in_stock", false\)/,
    );
  });

  it("one label, written once", () => {
    const typed = files.filter(
      (file) =>
        /Sold out at the provider/.test(read(file)) &&
        file !== "src/lib/stock.ts",
    );
    expect(typed).toEqual([]);
  });
});
