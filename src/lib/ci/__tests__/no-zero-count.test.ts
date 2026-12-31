import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { countWording, measuredLabel } from "@/lib/measured-label";
import {
  describeBiomarkers,
  statedBiomarkerCount,
} from "@/lib/resolve-test-fields";
import { buildTestSummary } from "@/lib/test-summary";

/**
 * A test whose provider states no count shows no count. "0 biomarkers" is a
 * claim, and a false one: 15 listed tests hold none.
 */
const MISSING = [
  {},
  { biomarker_count: null },
  { biomarker_count: undefined },
  { biomarker_count: 0 },
  { biomarker_count: 0, biomarkers_list: [], food_count: 0 },
  { biomarker_count: null, biomarker_count_qualifier: "up to" },
];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

/** A missing count handed to a label as 0. */
const ZERO_LABEL =
  /countLabel\(\s*[^,()]*(?:biomarker|marker|count)[^,()]*(?:\|\||\?\?)\s*0\s*,/i;
/** A number written straight before the noun, with 0 as its fallback. */
const ZERO_TEXT =
  /\{\s*[^{}]*(?:biomarker_?count|biomarkers(?:_list|List)?\??\.length)[^{}]*(?:\|\||\?\?)\s*0\s*\}\s*(?:bio)?markers?\b/i;

describe("a missing biomarker count is never 0", () => {
  it.each(MISSING)("the shared formatters say nothing for %j", (row) => {
    expect(measuredLabel(row)).toBeNull();
    expect(countWording(row)).toBeNull();
    expect(statedBiomarkerCount(row)).toBeNull();
    expect(describeBiomarkers(row)).toEqual({
      count: null,
      label: "Not stated by provider",
    });
    expect(
      buildTestSummary({
        testName: "A test",
        measurementCount: row.biomarker_count ?? null,
        turnaroundText: "2 days",
      }),
    ).not.toMatch(/\b0\b|covering/);
  });

  it("no page hands a label 0 for a count it does not hold", () => {
    const offenders = walk("src")
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) => {
        const source = readFileSync(file, "utf8");
        return ZERO_LABEL.test(source) || ZERO_TEXT.test(source);
      });
    expect(offenders).toEqual([]);
  });

  it("recognises both shapes", () => {
    expect(
      ZERO_LABEL.test(
        'countLabel(\n test.biomarker_count || 0,\n "biomarker")',
      ),
    ).toBe(true);
    expect(ZERO_TEXT.test("{test.biomarkerCount ?? 0} biomarkers")).toBe(true);
    expect(ZERO_TEXT.test("{test.biomarkers?.length ?? 0} biomarkers")).toBe(
      true,
    );
    expect(ZERO_LABEL.test('countLabel(providers.length, "provider")')).toBe(
      false,
    );
  });
});
