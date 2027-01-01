import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A test card has a Book button on its face, and some providers pay us when
 * a visitor books. So every screen that lists cards says so before the first
 * card. Until 30/12/2026 the note sat only inside each card's details
 * dialog: the category pages, /compare, the search page and the finder's
 * results showed Book buttons and no word about commission.
 */
const ROOT = process.cwd();
const CARD = /<(?:UniversalTestCard|UnifiedTestCard)\b/;
const NOTE = /<AffiliateCommissionNote\b/;

/** Files that render a card but are not the screen that lists it. */
const SHOWN_BY: Record<string, { file: string; says: RegExp }> = {
  // Wrappers around the card itself.
  "src/components/cards/UnifiedTestCard.tsx": {
    file: "src/components/cards/UniversalTestCard.tsx",
    says: NOTE,
  },
  // The home page states it in its own section, in words.
  "src/components/sections/HeroPopularTests.tsx": {
    file: "src/components/sections/DecisionInfrastructureSection.tsx",
    says: /pay us a commission/,
  },
  "src/components/sections/DreamHealthShowcase.tsx": {
    file: "src/components/sections/DecisionInfrastructureSection.tsx",
    says: /pay us a commission/,
  },
  // Shown by the one page that mounts each.
  "src/components/providers/ProviderTestsGrid.tsx": {
    file: "src/pages/ProviderProfilePage.tsx",
    says: NOTE,
  },
  "src/components/compare/RecommendedTestsCarousel.tsx": {
    file: "src/pages/CategoryLandingPage.tsx",
    says: NOTE,
  },
};

function screens(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return screens(path);
    return /\.tsx$/.test(entry.name) && !/\.(test|spec)\.tsx$/.test(entry.name)
      ? [path]
      : [];
  });
}

describe("affiliate disclosure beside booking links", () => {
  const cardFiles = screens(join(ROOT, "src"))
    .map((path) => relative(ROOT, path))
    .filter((file) => file !== "src/components/cards/UniversalTestCard.tsx")
    .filter((file) => CARD.test(readFileSync(file, "utf8")));

  it("finds the screens that list test cards", () => {
    expect(cardFiles.length).toBeGreaterThanOrEqual(8);
  });

  it("every screen that lists cards shows the note, itself or through the page that mounts it", () => {
    const silent = cardFiles.filter((file) => {
      if (NOTE.test(readFileSync(file, "utf8"))) return false;
      const cover = SHOWN_BY[file];
      return !cover || !cover.says.test(readFileSync(cover.file, "utf8"));
    });
    expect(silent).toEqual([]);
  });

  it("so does every screen and table with a booking control of its own", () => {
    // The cancer comparison page lists tests without the shared card. Until
    // 01/01/2027 it had Book buttons and no word about commission.
    const COVERED: Record<string, { file: string; says: RegExp }> = {
      "src/components/compare/ProviderComparisonTable.tsx": {
        file: "src/pages/ComparisonResultsPage.tsx",
        says: /We may earn a commission if you book/,
      },
      "src/components/compare/EnhancedComparisonTable.tsx": {
        file: "src/pages/CancerComparisonPage.tsx",
        says: /<EnhancedComparisonTable[\s\S]*<AffiliateCommissionNote\b/,
      },
    };
    const booking = screens(join(ROOT, "src"))
      .map((path) => relative(ROOT, path))
      .filter((file) => /\bbookingWords\(/.test(readFileSync(file, "utf8")));
    expect(booking.length).toBeGreaterThanOrEqual(7);
    const silent = booking.filter((file) => {
      if (NOTE.test(readFileSync(file, "utf8"))) return false;
      const cover = COVERED[file];
      return !cover?.says.test(readFileSync(cover.file, "utf8"));
    });
    expect(silent).toEqual([]);
  });

  it("the card's own dialog still carries the note beside its Book button", () => {
    expect(
      NOTE.test(
        readFileSync("src/components/cards/UniversalTestCard.tsx", "utf8"),
      ),
    ).toBe(true);
  });
});
