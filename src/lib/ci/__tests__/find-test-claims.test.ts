import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A page that opens the test finder gives no time and no number of questions:
 * the questions branch and nobody has timed them. Two cards on the home page
 * once said "60 seconds" and "Takes 2 minutes" for the same finder.
 */
const ROOT = process.cwd();
const CLAIM =
  /\b(\d+|a|one|two|three|four|five|six|seven|eight|nine|ten|a few|a couple of|under a|half a)[\s-]*(minutes?|mins?|seconds?|secs?)\b(?!-)|\bin (minutes|seconds)\b|\b\d+[\s-]*(quick |short )?questions?\b/i;

const files = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const path = `${dir}/${e.name}`;
    if (e.isDirectory()) return e.name === "__tests__" ? [] : files(path);
    return /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [path] : [];
  });

const withoutComments = (source: string) =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    // Tags and {" "} stand between words a visitor reads as one phrase.
    .replace(/<\/?(?:strong|em|b|span)\b[^>]*>|\{\s*" "\s*\}/g, " ");

describe("the test finder's entry points", () => {
  const entries = ["src/components", "src/pages", "src/routes"]
    .flatMap(files)
    .filter((f) => !/control|admin/i.test(f))
    .map((f) => ({
      f,
      source: withoutComments(readFileSync(join(ROOT, f), "utf8")),
    }))
    .filter(({ source }) => source.includes("/find-test"));

  it("finds the entry points", () => {
    expect(entries.length).toBeGreaterThan(5);
  });

  it("make no time or question-count claim", () => {
    expect(
      entries.filter(({ source }) => CLAIM.test(source)).map(({ f }) => f),
    ).toEqual([]);
  });

  it("share one line on the home page", () => {
    for (const file of [
      "src/pages/Index.tsx",
      "src/components/sections/DreamHealthShowcase.tsx",
    ]) {
      const source = readFileSync(join(ROOT, file), "utf8");
      expect([file, source.includes("<FindTestFacts")]).toEqual([file, true]);
    }
  });

  it.each([
    "Takes 2 minutes",
    "60 seconds, free",
    "tests in minutes",
    "8 quick questions",
  ])("recognises %s as a claim", (text) => expect(CLAIM.test(text)).toBe(true));
});
