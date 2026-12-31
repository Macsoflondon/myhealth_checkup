import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * The database's REST service answers with at most 1,000 rows, whatever
 * .limit() asks for, and says nothing about the rest. A read that asks for
 * more is counted or searched as if it were whole. Such a read pages through
 * allRows (supabase/functions/_shared/all-rows.ts), or counts with
 * { count: "exact" }.
 */
const asksTooMuch = (source: string) =>
  [...source.matchAll(/\.limit\(\s*([\d_]+)\s*\)/g)].some(
    (match) => Number((match[1] ?? "").replaceAll("_", "")) > 1_000,
  );

/** Reads of other packages that still ask for more. The list may only shrink. */
const known = new Set([
  "src/lib/admin/control-data.server.ts",
  "src/services/educational-test-catalogue.ts",
  "supabase/functions/scraper-health-check/index.ts",
]);

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory())
      return ["node_modules", "_vendor"].includes(entry.name)
        ? []
        : files(path);
    return /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) ? [path] : [];
  });

it("guard recognises a limit over 1,000", () => {
  expect(asksTooMuch(".limit(5000)")).toBe(true);
  expect(asksTooMuch(".limit(20_000)")).toBe(true);
  expect(asksTooMuch(".limit(1000)")).toBe(false);
});

it("no read asks for more rows than the database will send", () => {
  const found = [...files("src"), ...files("supabase/functions")].filter(
    (path) => asksTooMuch(readFileSync(path, "utf8")),
  );
  expect(found.filter((path) => !known.has(path))).toEqual([]);
  expect([...known].filter((path) => !found.includes(path))).toEqual([]);
});
