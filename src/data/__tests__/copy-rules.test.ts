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

  it("finds each fault", () => {
    expect(
      faults(
        'const a = ["Low iron — tired", "High; low", "trusted UK providers"]; const b = `${n} tests — ${m} providers — more`;',
      ),
    ).toHaveLength(5);
  });
});
