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
const typed = (digits: string | undefined) =>
  Number((digits ?? "").replaceAll("_", ""));
/** `const MANY = 5000;` in the same file, as .limit(MANY) reads it. */
const withNumbers = (source: string) =>
  source.replace(/\.limit\(\s*([A-Z][A-Z0-9_]*)\s*\)/g, (call, name) => {
    const value = new RegExp(`\\bconst ${name}\\s*=\\s*([\\d_]+)\\s*;`).exec(
      source,
    )?.[1];
    return value ? `.limit(${value})` : call;
  });
const asksTooMuch = (written: string, source = withNumbers(written)) =>
  [...source.matchAll(/\.limit\(\s*([\d_]+)\s*\)/g)].some(
    (match) => typed(match[1]) > 1_000,
  ) ||
  [...source.matchAll(/\.range\(\s*([\d_]+)\s*,\s*([\d_]+)\s*\)/g)].some(
    (match) => typed(match[2]) - typed(match[1]) >= 1_000,
  );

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
  expect(asksTooMuch("const MANY = 5_000;\nq.limit(MANY)")).toBe(true);
  expect(asksTooMuch(".limit(1000)")).toBe(false);
  expect(asksTooMuch(".range(0, 4999)")).toBe(true);
  expect(asksTooMuch(".range(0, 999)")).toBe(false);
  expect(asksTooMuch(".range(from, to)")).toBe(false);
});

it("no read asks for more rows than the database will send", () => {
  const found = [...files("src"), ...files("supabase/functions")].filter(
    (path) => asksTooMuch(readFileSync(path, "utf8")),
  );
  expect(found).toEqual([]);
});
