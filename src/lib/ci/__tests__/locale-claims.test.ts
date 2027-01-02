import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A locale string types no figure. Every count, price and result time comes
 * from the database, so a number in a translation is one nobody updates.
 * Until 31/12/2026 each file held "8 trusted providers", "200+ available
 * tests", "150 + nationwide clinics" and "Test results in 3-5 days".
 */
const DIR = "src/locales";
const FIGURE = /\p{Nd}/u;

const strings = (value: unknown, path = ""): [string, string][] =>
  typeof value === "string" || typeof value === "number"
    ? [[path, String(value)]]
    : Object.entries((value ?? {}) as Record<string, unknown>).flatMap(
        ([key, inner]) => strings(inner, path ? `${path}.${key}` : key),
      );
const typed = (json: unknown) =>
  strings(json)
    .filter(([, text]) => FIGURE.test(text))
    .map(([path, text]) => `${path}: ${text}`);

describe("the locale files", () => {
  const files = readdirSync(DIR).filter((file) => file.endsWith(".json"));

  it("are all twelve read here", () => expect(files).toHaveLength(12));

  it.each(files)("%s types no figure", (file) => {
    const json: unknown = JSON.parse(readFileSync(join(DIR, file), "utf8"));
    expect(typed(json)).toEqual([]);
  });

  it("would catch a count in any script", () => {
    expect(
      typed({
        hero: { a: "8 trusted providers", b: "\u0663 clinics", c: "Tests" },
      }),
    ).toHaveLength(2);
  });
});
