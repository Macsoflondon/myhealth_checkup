import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Supabase applies a migration file as one batch in an implicit transaction.
// psql with --single-transaction, which the local replays use, opens an
// explicit one, so a statement that needs or forbids an explicit transaction
// block passes here and fails on the preview branch and on production. On
// 31/12/2026 a top-level LOCK TABLE did exactly that. Applied migrations are
// history and are not read.
const DIR = resolve(import.meta.dirname, "../../../../supabase/migrations");
const FIRST_CHECKED = "20261231000000";

/** The file with comments, strings and dollar-quoted bodies blanked out. */
const topLevel = (sql: string): string =>
  sql
    .replace(/\$([A-Za-z_]*)\$[\s\S]*?\$\1\$/g, " ")
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/'(?:[^']|'')*'/g, "''");

const RULES: [RegExp, string][] = [
  [
    /(^|;)\s*lock\s+table\b/i,
    "LOCK TABLE at the top level (put it inside a do block)",
  ],
  [
    /(^|;)\s*(begin|start\s+transaction|commit|end|rollback)\s*;/i,
    "its own transaction control",
  ],
  [/(^|;)\s*(savepoint|release\s+savepoint)\b/i, "a savepoint"],
  [
    /\b(create|drop)\s+(unique\s+)?index\s+concurrently\b/i,
    "an index built CONCURRENTLY",
  ],
  [/\breindex\b[^;]*\bconcurrently\b/i, "REINDEX CONCURRENTLY"],
  [/(^|;)\s*vacuum\b/i, "VACUUM"],
  [/(^|;)\s*alter\s+system\b/i, "ALTER SYSTEM"],
];

const faults = (sql: string): string[] => {
  const text = topLevel(sql);
  return RULES.filter(([pattern]) => pattern.test(text)).map(
    ([, what]) => what,
  );
};

describe("a migration runs as one batch in an implicit transaction", () => {
  it("knows the statements the runner refuses", () => {
    expect(
      faults("select 1;\nlock table public.t in share mode;"),
    ).toHaveLength(1);
    expect(faults("begin;\nselect 1;\ncommit;")).toHaveLength(1);
    expect(faults("create index concurrently i on t (a);")).toHaveLength(1);
    expect(faults("vacuum public.t;")).toHaveLength(1);
    expect(faults("savepoint a;")).toHaveLength(1);
  });

  it("lets the same words through inside a block, a comment or a string", () => {
    expect(
      faults(
        "do $$\nbegin\n  lock table public.t in share mode;\nend $$;\n-- lock table x;\nselect 'vacuum; commit;';",
      ),
    ).toEqual([]);
    expect(
      faults(
        "create function f() returns void language plpgsql as $fn$\nbegin\n  lock table public.t;\nend $fn$;",
      ),
    ).toEqual([]);
  });

  it("holds for every migration of this pass and later", () => {
    const files = readdirSync(DIR)
      .filter((name) => name.endsWith(".sql") && name >= FIRST_CHECKED)
      .sort();
    expect(files.length).toBeGreaterThan(40);
    const bad = files.flatMap((name) =>
      faults(readFileSync(join(DIR, name), "utf8")).map(
        (what) => `${name}: ${what}`,
      ),
    );
    expect(bad).toEqual([]);
  });
});
