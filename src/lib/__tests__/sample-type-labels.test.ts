import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeSampleType, sampleTypeLabel } from "@/lib/sampleType";
import { migrationFile } from "@/test/migration-file";

/** Every token unified_provider_tests.sample_type can hold (20261231195100). */
const TOKENS = [
  "capillary",
  "nail",
  "semen",
  "multiple",
  "urine_or_swab",
  "finger_prick",
  "venous",
  "saliva",
  "stool",
  "urine",
  "buccal_swab",
  "swab",
  "other",
];
const migration = readFileSync(
  migrationFile("listing_count_wording_and_no_guessed_sample"),
  "utf8",
);
const bundles = ["mcp"].map(
  (name) =>
    [
      name,
      readFileSync(`supabase/functions/${name}/index.ts`, "utf8"),
    ] as const,
);

describe("sample type labels", () => {
  it("covers every token the listing can hold", () => {
    const wording =
      /-- The test's own wording first[\s\S]*?end as norm_sample_type/.exec(
        migration,
      )?.[0] ?? "";
    const held = [...wording.matchAll(/(?:then|else) '([a-z_]+)'/g)].map(
      (match) => match[1],
    );
    expect(new Set(held)).toEqual(new Set(TOKENS));
  });

  it("puts each token in plain words, never the raw token", () => {
    for (const token of TOKENS) {
      const { token: known, label } = describeSampleType(token);
      expect(known, token).toBe(token);
      expect(label, token).toMatch(/^[A-Z][A-Za-z -]+(?: \(.+\))?$/);
    }
    expect(["swab", "semen", "other"].map(sampleTypeLabel)).toEqual([
      "Swab",
      "Semen sample",
      "Another type of sample",
    ]);
    // Another type of sample is never read as blood or as a home kit's.
    expect(describeSampleType("other")).toMatchObject({
      isBlood: false,
      isHomeCollectable: false,
    });
  });

  // The two functions hold a generated copy: `vite build` writes it again.
  it.each(bundles)("the %s function carries the same labels", (_name, text) => {
    for (const token of TOKENS)
      expect(text).toContain(
        `${token}: ${JSON.stringify(describeSampleType(token).label)}`,
      );
  });
});
