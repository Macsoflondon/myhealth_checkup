// Every rating on the site comes from provider_ratings through
// provider-ratings-service.ts, which holds the check date and the age limit.
// A rating typed into the code has neither, and structured data cannot carry a
// date: search engines were told each listed test had its provider's score.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const files = execFileSync("git", ["ls-files", "src", "functions"], {
  encoding: "utf8",
})
  .split("\n")
  .filter(
    (file) => /\.(ts|tsx)$/.test(file) && !/\.test\.|routeTree/.test(file),
  );

const holding = (pattern: RegExp): string[] =>
  files.filter((file) => pattern.test(readFileSync(file, "utf8")));

describe("ratings", () => {
  it("are not typed into the code", () => {
    expect(holding(/\b[1-5]\.\d\s?\/\s?5\b/)).toEqual([]);
    expect(holding(/\b(?:rating|reviewCount)=\{\s*\d/)).toEqual([]);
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
    expect(holding(/\.from\(\s*["']provider_ratings["']\s*\)/)).toEqual([
      "src/services/provider-ratings-service.ts",
    ]);
  });
});
