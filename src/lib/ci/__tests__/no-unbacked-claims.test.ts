import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Claims the site may not make in its own voice, because no record backs
 * them. Each was live until 30/12/2026.
 */
const ROOT = process.cwd();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "__tests__" ? [] : sourceFiles(path);
    return /\.(ts|tsx|json)$/.test(entry.name) &&
      !/\.(test|spec)\./.test(entry.name)
      ? [path]
      : [];
  });
}

const lines = sourceFiles(join(ROOT, "src")).flatMap((path) => {
  const file = relative(ROOT, path).replaceAll("\\", "/");
  return readFileSync(path, "utf8")
    .split("\n")
    .map((text, index) => ({ file, line: index + 1, text }));
});

describe("claims no record backs", () => {
  it("names no security certificate as held by us or by every provider", () => {
    // The FAQ page said "All providers are GDPR-compliant with ISO 27001
    // certified data security" and that all data is "encrypted using
    // industry-standard AES-256", while the Trust Centre says we claim no
    // such certificate. A line may still report what one provider states,
    // or say that we do not hold a certificate.
    const certificate = /ISO[ -]?27001|AES-256|SOC ?2|HIPAA/i;
    const attributed =
      /\bstates?\b|provider-stated|do not claim|not certified/i;
    const found = lines
      .filter(({ text }) => certificate.test(text) && !attributed.test(text))
      // The Trust Centre's denial runs over two lines.
      .filter(({ file }) => file !== "src/pages/TrustCentrePage.tsx")
      .map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
  });

  it("claims no customers, sales rank or rating that nothing measures", () => {
    // Until 30/12/2026: "Trusted by thousands", "50,000+ Customers served",
    // "4.8\u2605 Average rating" (passed to fourteen category pages), "Join
    // thousands of customers", a "Best selling" sort that ordered by
    // biomarker count, and a home section headed "most popular tests ... of
    // the week" that showed the first test of each provider by name.
    const claim =
      /trusted by thousands|thousands of (?:customers|people|users|patients)|customers served|average rating|highest[- ]rated tests|best[- ]selling|best selling|join thousands|\d[\d,]*\+ (?:customers|users|people|reviews|tests compared)|\d\.\d ?\u2605|of the week/i;
    const found = lines
      .filter(({ text }) => claim.test(text))
      // The reviews route explains in a comment that the site holds none.
      .filter(({ file }) => file !== "src/routes/reviews.tsx")
      .map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
  });

  it("says nothing about order, popularity or reviews that the site does not do", () => {
    // Until 02/01/2027: "Nearest clinic" and "Accreditation strength" sorts
    // that never existed, "sponsored placements are labelled" with no
    // sponsored place anywhere, "most-booked tests" and "popular searches"
    // that nothing counts, a partner "of the month" that never changed,
    // prices "refreshed daily", and provider pages titled "reviews and tests".
    const claim =
      /nearest clinic|accreditation strength|sponsored placements?|most[- ]booked|popular (?:searches|destinations)\b|of the month|refreshed (?:daily|regularly)|reviews and tests|reviewed and compared|reviews and endorsements|value="relevance"|(?:loading )?live prices (?:are|")|\b(?:top|best|highly)[- ]rated\b/i;
    const files = [
      // "home.popularSearches" in the locale files is not shown anywhere.
      ...lines.filter(({ file }) => !file.startsWith("src/locales/")),
      ...["public/llms.txt", "public/manifest.json"].flatMap((file) =>
        readFileSync(join(ROOT, file), "utf8")
          .split("\n")
          .map((text, index) => ({ file, line: index + 1, text })),
      ),
    ];
    const found = files
      .filter(({ text }) => claim.test(text))
      .filter(({ text }) => !/^\s*(?:\/\/|\*|\/\*)/.test(text))
      .map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
  });

  it("dates no page with today's date", () => {
    // The terms said "Last updated" and then the day of the visit.
    const found = lines
      .filter(({ file }) => /^src\/(pages|components)\//.test(file))
      .filter(({ text }) => /new Date\(\)\.toLocaleDateString/.test(text))
      .map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
  });

  it("does not call prices real-time or live", () => {
    // Prices are read from each provider every six hours. Two FAQ answers
    // and the web manifest said "real-time" until 30/12/2026.
    const claim =
      /real[- ]?time (?:pric|rate|cost)|pric\w* (?:are |is )?(?:updated |shown |displayed )?(?:in )?real[- ]?time|live price feed|always see current/i;
    const found = lines
      .filter(({ text }) => claim.test(text))
      .map(({ file, line }) => `${file}:${line}`);
    expect(found).toEqual([]);
    expect(readFileSync("public/manifest.json", "utf8")).not.toMatch(
      /real[- ]?time/i,
    );
  });

  it("types no price into a category page's title or description", () => {
    // Ten category titles said "from \u00a339", "from \u00a349" and so on.
    // None matched the cheapest listed test: hormones said 39 where it was
    // 27, men's health 49 where it was 19. A price on a page comes from the
    // catalogue.
    const typedPrice = /\u00a3\s?\d/;
    const inCategoryContent = lines
      .filter(({ file }) => file === "src/data/categoryContent.ts")
      .filter(({ text }) => typedPrice.test(text))
      .map(({ line }) => `src/data/categoryContent.ts:${line}`);
    expect(inCategoryContent).toEqual([]);
    const inPageHeads = lines
      .filter(({ file }) => /^src\/(pages|routes)\//.test(file))
      .filter(({ text }) =>
        /\b(?:seoTitle|seoDescription|subtitle|title|description)\s*[:=]/.test(
          text,
        ),
      )
      .filter(({ text }) => typedPrice.test(text))
      .map(({ file, line }) => `${file}:${line}`);
    expect(inPageHeads).toEqual([]);
  });

  it("says nothing on a test card about review or GDPR for every test", () => {
    // The card's details listed "Clinical review available" and "GDPR
    // compliant" for all 765 tests. 24 record a review. The price by route
    // already names a review the buyer pays for.
    const card = readFileSync(
      join(ROOT, "src/components/cards/UniversalTestCard.tsx"),
      "utf8",
    );
    expect(card).not.toMatch(/Clinical review|GDPR|GP[- ]review/i);
  });

  it("shows no button that does nothing on the privacy policy", () => {
    const policy = readFileSync(
      join(ROOT, "src/components/compliance/PrivacyPolicy.tsx"),
      "utf8",
    );
    const buttons = policy.match(/<Button\b[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.filter((tag) => !/onClick=|asChild/.test(tag))).toEqual([]);
  });
});
