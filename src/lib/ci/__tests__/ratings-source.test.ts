// Every rating on the site comes from provider_ratings through
// provider-ratings-service.ts, which holds the check date and the age limit.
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

const holding = (pattern: RegExp): string[] =>
  files.filter((file) => pattern.test(readFileSync(file, "utf8")));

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

  it("are not published as structured data on listing pages", () => {
    expect(
      holding(/AggregateRating/).filter(
        // Builds a provider's own record only when a caller passes a rating. None does.
        (file) => file !== "src/lib/seo/structured-data.ts",
      ),
    ).toEqual([]);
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
