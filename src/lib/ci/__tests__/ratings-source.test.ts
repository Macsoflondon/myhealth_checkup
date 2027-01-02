// Every rating on the site comes from provider_ratings through
// provider-ratings-service.ts, which holds the check date and the age limit. It is
// the score the provider states on its own website, with a link to its listing.
// A rating typed into the code has neither, and structured data cannot carry a
// date: search engines were told each listed test had its provider's score.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const files = execFileSync(
  "git",
  [
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "src",
    "supabase/functions",
  ],
  {
    encoding: "utf8",
  },
)
  .split("\n")
  .filter(
    (file) =>
      /\.(ts|tsx|json)$/.test(file) &&
      !/\.test\.|_test\.ts$|routeTree|_vendor/.test(file) &&
      existsSync(file),
  );

/** A score beside the word, with no "out of 5". */
const NAMED =
  /\brated (?:at )?[1-5]\.\d\b|\bTrustpilot (?:score|rating)(?: of|:)? [1-5]\.\d\b/i;

/**
 * The one file that reads a provider's page for the score it states. Its
 * comments quote the ways a page words one ("Feefo 4.7/5"). No page of the site
 * can import it: it is an edge function's own file.
 */
const PAGE_READER =
  "supabase/functions/refresh-trustpilot-ratings/provider-pages.ts";

const holding = (pattern: RegExp): string[] =>
  files.filter(
    (file) => file !== PAGE_READER && pattern.test(readFileSync(file, "utf8")),
  );

describe("ratings", () => {
  it("are not typed into the code", () => {
    expect(holding(/\b[1-5]\.\d\s?\/\s?5\b/)).toEqual([]);
    expect(holding(/\b[1-5]\.\d (?:out of (?:5|five)|stars?)\b/i)).toEqual([]);
    expect(holding(NAMED)).toEqual([]);
    for (const claim of ["Rated 4.7 on Trustpilot", "Trustpilot score: 4.5"])
      expect(NAMED.test(claim), claim).toBe(true);
    // A property, an attribute or a structured data field.
    expect(
      holding(
        /\b(?:rating|ratingValue|reviewCount|review_count|totalReviews)["']?\s*(?:=\{|:)\s*["']?[1-9]/,
      ),
    ).toEqual([]);
  });

  it("are not published as structured data", () => {
    expect(holding(/aggregateRating/i)).toEqual([]);
  });

  it("only reach the sentence that names their source", () => {
    // Anything else that read a score could sort, filter or badge by it, and
    // scores from different platforms cannot be compared.
    expect(holding(/useProviderRatings\(\)/)).toEqual([
      "src/components/providers/ProviderRatingBadge.tsx",
      "src/hooks/queries/useProviderRatings.ts",
    ]);
  });

  it("are read from provider_ratings in one place", () => {
    // The job that checks the ratings writes the table.
    const reading = (pattern: RegExp) =>
      holding(pattern).filter((file) => file.startsWith("src/"));
    expect(reading(/\.from\(\s*["']provider_ratings["']\s*\)/)).toEqual([
      "src/services/provider-ratings-service.ts",
    ]);
  });
});
