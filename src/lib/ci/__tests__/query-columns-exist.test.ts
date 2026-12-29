import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * A query that orders or filters by a column the table does not have answers
 * an error, and the page shows an empty list. That is how saved providers
 * stopped loading: production lost saved_providers.created_at outside a
 * migration and the site went on ordering by it (fixed 29/12/2026, migration
 * 20261229160400).
 *
 * This guard reads every `.from("table")` chain in src/ and checks each
 * ordered or filtered column against the generated database types. The types
 * are regenerated from the live database, so a column that disappears there
 * fails this test before a visitor meets the empty list.
 */
const ROOT = join(process.cwd(), "src");
const TYPES = join(ROOT, "integrations/supabase/types.ts");

/**
 * Tables a migration in this repository creates and the generated types do
 * not list yet. Remove a name once the types hold the table.
 */
const NOT_IN_TYPES_YET = new Set([
  // Migration 20261229160200_provider_price_changes.sql.
  "provider_price_changes",
]);

const METHODS = [
  "order",
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "in",
  "is",
  "like",
  "ilike",
  "contains",
  "overlaps",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name === "__tests__" ? [] : sourceFiles(path);
    }
    if (path === TYPES) return [];
    return /\.(ts|tsx)$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)
      ? [path]
      : [];
  });
}

/** Table or view name to the columns of its Row type. */
function columnsByTable(types: string): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>();
  const block = /\n {6}([a-z_0-9]+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\}/g;
  for (const match of types.matchAll(block)) {
    const columns = tables.get(match[1]) ?? new Set<string>();
    for (const line of match[2].matchAll(/^\s+([A-Za-z_0-9]+)\??:/gm)) {
      columns.add(line[1]);
    }
    tables.set(match[1], columns);
  }
  return tables;
}

interface Use {
  file: string;
  table: string;
  method: string;
  column: string;
}

/** Every ordered or filtered column, with the table its chain reads. */
function columnUses(file: string, source: string): Use[] {
  const uses: Use[] = [];
  const call = new RegExp(
    `\\.(${METHODS.join("|")})\\(\\s*["']([A-Za-z_0-9]+)["']\\s*(,\\s*\\{[^}]*\\})?`,
    "g",
  );
  for (const from of source.matchAll(/\.from\(\s*["']([a-z_0-9]+)["']\s*\)/g)) {
    const rest = source.slice((from.index ?? 0) + from[0].length);
    // The chain ends at the next query, the end of the statement or a blank
    // line, whichever comes first.
    const ends = [/\.from\(/, /;\s*\n/, /\n\s*\n/]
      .map((pattern) => rest.search(pattern))
      .filter((at) => at >= 0);
    const chain = rest.slice(0, ends.length ? Math.min(...ends) : rest.length);
    for (const use of chain.matchAll(call)) {
      // A column of a joined table is named through these options.
      if (/referencedTable|foreignTable/.test(use[3] ?? "")) continue;
      uses.push({ file, table: from[1], method: use[1], column: use[2] });
    }
  }
  return uses;
}

describe("columns the site orders and filters by", () => {
  const tables = columnsByTable(readFileSync(TYPES, "utf8"));
  const uses = sourceFiles(ROOT).flatMap((path) =>
    columnUses(relative(ROOT, path), readFileSync(path, "utf8")),
  );

  it("reads the generated types and finds the queries", () => {
    expect(tables.size).toBeGreaterThan(100);
    expect(tables.get("saved_providers")?.has("provider_id")).toBe(true);
    expect(uses.length).toBeGreaterThan(300);
  });

  it("every ordered or filtered column exists on its table", () => {
    const missing = uses
      .filter((use) => tables.has(use.table))
      .filter((use) => !tables.get(use.table)?.has(use.column))
      .map(
        (use) =>
          `${use.file}: .${use.method}("${use.column}") on ${use.table}, which has no such column`,
      );
    expect([...new Set(missing)]).toEqual([]);
  });

  it("every table read this way is in the generated types", () => {
    const unknown = new Set(
      uses
        .map((use) => use.table)
        .filter((table) => !tables.has(table) && !NOT_IN_TYPES_YET.has(table)),
    );
    expect([...unknown]).toEqual([]);
  });

  it("saved providers are ordered by a column the table has", () => {
    expect(
      uses.some(
        (use) =>
          use.table === "saved_providers" &&
          use.method === "order" &&
          use.column === "created_at",
      ),
    ).toBe(true);
    expect(tables.get("saved_providers")?.has("created_at")).toBe(true);
  });

  it("finds a column that is not there", () => {
    const found = columnUses(
      "example.ts",
      'supabase.from("saved_providers").select("*").order("saved_on", { ascending: false });',
    );
    expect(found).toEqual([
      {
        file: "example.ts",
        table: "saved_providers",
        method: "order",
        column: "saved_on",
      },
    ]);
    expect(tables.get("saved_providers")?.has("saved_on")).toBe(false);
  });
});
