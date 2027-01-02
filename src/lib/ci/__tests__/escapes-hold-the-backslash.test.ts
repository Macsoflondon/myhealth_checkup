import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * A replace that puts a backslash before the signs it finds must find the
 * backslash too. Left out, the text `\.` becomes `\\.`, which is an escaped
 * backslash and then a dot that means something again. GitHub's code scan
 * failed the pull request for one on 01/01/2027. This says it before the push.
 */
const ESCAPE =
  /\.replace(?:All)?\(\s*\/((?:\\.|[^\\/\n])+)\/[a-z]*,\s*(?:"\\\\(?:\$[&1]|[^"\\\w])"|'\\\\(?:\$[&1]|[^'\\\w])'|\(?\w+\)?\s*=>\s*`\\\\\$\{\w+\}`)/g;
/** The step before it in the same chain that doubles every backslash. */
const DOUBLED = /\.replace(?:All)?\(\s*(?:\/\\\\\/g|"\\\\"),\s*"\\\\\\\\"\s*\)/;

function escapesIn(source: string) {
  return [...source.matchAll(ESCAPE)].map((match) => {
    const before = source.slice(0, match.index);
    const chain = before.slice(
      Math.max(before.lastIndexOf(";"), before.lastIndexOf("{")) + 1,
    );
    return {
      at: before.split("\n").length,
      safe: new RegExp(match[1]!).test("\\") || DOUBLED.test(chain),
    };
  });
}

it("knows an escape that leaves the backslash out", () => {
  const safe = (source: string) => escapesIn(source).map((found) => found.safe);
  // The line GitHub refused.
  expect(safe(String.raw`.replace(/[.+?^$|[\]]/g, "\\$&")`)).toEqual([false]);
  expect(
    safe(String.raw`a.replace(/[%_]/g, (ch) => ${"`"}\\${"${ch}`"})`),
  ).toEqual([false]);
  expect(safe(String.raw`a.replace(/([%_])/g, "\\$1")`)).toEqual([false]);
  expect(safe(String.raw`a.replace(/"/g, '\\"')`)).toEqual([false]);
  expect(safe(String.raw`.replace(/[\\.+?^$|[\]]/g, "\\$&")`)).toEqual([true]);
  expect(
    safe(String.raw`return v.replace(/\\/g, "\\\\").replace(/%/g, "\\%");`),
  ).toEqual([true]);
  // Another statement's step says nothing about this one.
  expect(
    safe(String.raw`b = v.replace(/\\/g, "\\\\"); c = v.replace(/%/g, "\\%");`),
  ).toEqual([false]);
  // Not an escape of what was found.
  expect(safe(String.raw`v.replace(/</g, "\\u003c")`)).toEqual([]);
});

it("no escape in the repository leaves the backslash out", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory())
        return /^(?:_vendor|node_modules)$/.test(entry.name) ? [] : walk(path);
      return /\.[mc]?[jt]sx?$/.test(entry.name) ? [path] : [];
    });
  const self = "escapes-hold-the-backslash.test.ts";
  const found = ["src", "scripts", "supabase/functions", "tests", "plugins"]
    .flatMap(walk)
    .filter((path) => !path.endsWith(self))
    .flatMap((path) =>
      escapesIn(readFileSync(path, "utf8")).map((one) => ({ path, ...one })),
    );
  // So a change to the pattern cannot leave this with nothing to read.
  expect(found.length).toBeGreaterThan(10);
  expect(
    found.filter(({ safe }) => !safe).map(({ path, at }) => `${path}:${at}`),
  ).toEqual([]);
});
