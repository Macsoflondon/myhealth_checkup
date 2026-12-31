import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * The guides, goals, symptoms and category pages take their words from
 * src/data. Until 31/12/2026 those files held 55 em dashes, and called our
 * providers "trusted" and "top", which no record backs.
 */
const FAULTS: [RegExp, string][] = [
  [/—/, "em dash"],
  [/[\p{L})]; \p{L}/u, "semicolon"],
  [
    /\b(?:trusted|top private|leading (?:UK|provider)|best price|biggest killer)\b/i,
    "a claim with no record",
  ],
  // Until 31/12/2026 a card said "Many tests include review by fertility
  // specialists", which the listing states for no such group of tests.
  [
    /\b(?:most|many) (?:tests|providers|results|kits)\b(?=.*\b(?:review|free of charge|packages?|working days|express)\b)|\bactionable recommendations\b/i,
    "a claim with no record",
  ],
  // A time comes from the listing. Nobody types one for a group of tests.
  [
    /\bresults?\b[^.]*\b(?:\d+|few)(?: ?(?:-|to|\u2013) ?\d+)? working days\b/i,
    "a typed result time",
  ],
  // The one regular check the site may name is the NHS Health Check.
  [
    /\bannual (?:health check is recommended|testing (?:may be considered|from))|\btest annually\b/i,
    "advice to test on a schedule",
  ],
];

const strings = (source: string): string[] => {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isStringLiteralLike(node)) found.push(node.text);
    // The words of a text with values in it: `Compare ${n} tests`.
    if (ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node))
      found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile("a.ts", source, ts.ScriptTarget.Latest, true));
  return found;
};
const faults = (source: string) =>
  strings(source).flatMap((text) =>
    FAULTS.filter(([pattern]) => pattern.test(text)).map(
      ([, what]) => `${what}: ${text}`,
    ),
  );

describe("the words in src/data", () => {
  it("follow the site's prose rules", () => {
    const files = readdirSync("src/data", {
      recursive: true,
      encoding: "utf8",
    }).filter((file) => file.endsWith(".ts") && !file.includes(".test."));
    expect(files).toContain("compare/cancerBiomarkers.ts");
    expect(files.length).toBeGreaterThan(6);
    expect(
      files.flatMap((file) => faults(readFileSync(`src/data/${file}`, "utf8"))),
    ).toEqual([]);
  });

  it("finds what the category and goal pages used to say", () => {
    for (const said of [
      "Many tests include review by fertility specialists who can explain your results.",
      "Many providers offer couples' packages.",
      "Get actionable recommendations based on your unique hormonal profile.",
      "Most hormone test results are available within 2-5 working days.",
      "Most results returned in a few working days",
      "For healthy adults, an annual health check is recommended.",
      "Start annual testing from age 30.",
    ])
      expect(faults(`const a = ${JSON.stringify(said)};`), said).not.toEqual(
        [],
      );
  });

  it("finds each fault", () => {
    expect(
      faults(
        'const a = ["Low iron — tired", "High; low", "trusted UK providers"]; const b = `${n} tests — ${m} providers — more`;',
      ),
    ).toHaveLength(5);
  });
});
