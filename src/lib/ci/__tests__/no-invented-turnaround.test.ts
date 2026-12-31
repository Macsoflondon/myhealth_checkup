import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { countLabel } from "@/lib/count-label";

/** Every source file that can show a test, tests and sample data left out. */
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "__tests__" ? [] : files(path);
    return /\.tsx?$/.test(entry.name) &&
      !/\.test\.|testFinderSeed|routeTree/.test(entry.name)
      ? [path]
      : [];
  });

describe("what a card says about a test", () => {
  it("never falls back to a made-up time for results", () => {
    // Until 29/12/2026 a test with no stated time showed "2-5 days" or
    // "Typical 3 to 5 days", and Clinilabs, which says "Same Day", "3-6 days".
    const guess =
      /(?:\|\||\?\?)\s*["'`](?:Typical |Within |Up to )?\d+(?:\s?(?:[-\u2013]|to)\s?\d+)? (?:working |business )?(?:days?|hours?)|^\s*\d+[-\u2013]\d+ (?:working )?days\s*$|PROVIDER_TURNAROUND/m;
    const found = files("src/components")
      .concat(files("src/pages"), files("src/hooks"), files("src/lib"))
      .concat(files("src/services"), files("src/constants"))
      .filter((path) => guess.test(readFileSync(path, "utf8")));
    expect(found).toEqual([]);
  });

  it("types no result time for a provider as a whole", () => {
    // Each test page prints its own row's result time. Until 30/12/2026 the
    // page also printed a sentence typed once per provider: Medichecks
    // "Results in 3 working days" on all 192 pages, true for 48 of them, and
    // Goodbody "2 to 3 working days" beside a row that says 17.
    const config = readFileSync(
      "src/constants/providerTestPageConfig.ts",
      "utf8",
    );
    const typed = config
      .split("\n")
      .filter((line) =>
        /working days?|same[- ]day|next[- ]day|\b\d+\s*(?:hours?|days?)\b|turnaround/i.test(
          line,
        ),
      );
    expect(typed).toEqual([]);
  });

  it("types no result time, count or description on the home page wheel", () => {
    // Until 30/12/2026 the featured wheel typed all three for each kit. Five
    // of ten disagreed with the listed test: "3 working days" beside a test
    // listed at 1 to 2, "32 biomarkers" for a test that measures 11.
    const wheel = readFileSync(
      "src/components/sections/FeaturedPartnerWheel.tsx",
      "utf8",
    );
    const typed = wheel
      .split("\n")
      .filter((line) =>
        /\d[\d\u2013-]*\s*(?:working )?(?:days?|weeks?)\b|\d+\+?\s*(?:biomarkers?|cancer types|HPV types|UK clinics|clinics)|GP[- ]review|GP report|\b(?:turnaround|biomarkers|about):\s*["'`]/i.test(
          line,
        ),
      );
    expect(typed).toEqual([]);
    expect(wheel).toContain("useFeaturedKits");
  });

  it("never writes a count beside a fixed plural", () => {
    expect([0, 1, 2, 1204].map((n) => countLabel(n, "biomarker"))).toEqual([
      "0 biomarkers",
      "1 biomarker",
      "2 biomarkers",
      "1,204 biomarkers",
    ]);
    const plural = /\}\s*(?:biomarkers|markers)\b/;
    const found = files("src/components")
      .concat(files("src/pages"), files("src/design-system"))
      .filter((path) =>
        readFileSync(path, "utf8")
          .split("\n")
          .some(
            (line) => plural.test(line) && !/total\.|\.length\}/.test(line),
          ),
      );
    expect(found).toEqual([]);
  });
});
