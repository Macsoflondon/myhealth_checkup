import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  argumentsInTypes,
  columnsInTypes,
  compareColumns,
  parseLiveColumns,
} from "../../../../scripts/lib/schema-types.mjs";
import {
  constantsIn,
  databaseUses,
  filteredColumns,
  selectedColumns,
} from "./helpers/database-uses";
import { awaitedColumns } from "./helpers/awaiting-approval";

/**
 * A query that names a column the table does not have answers an error, and
 * the page shows an empty list. That is how saved providers stopped loading:
 * production lost saved_providers.created_at outside a migration and the site
 * went on ordering by it (fixed 29/12/2026, migration 20261229160400).
 *
 * This guard reads every query in src/ and supabase/functions and checks each
 * column it selects, filters by, orders by or writes, each function argument,
 * storage bucket and edge function, against the generated database types and
 * the repository. Until 31/12/2026 it read ordered and filtered columns in
 * src/ only, up to the end of the first statement.
 *
 * It trusts the types. scripts/check-types-match-live.mjs compares those with
 * the live database each day and after each merge.
 */
const TYPES = "src/integrations/supabase/types.ts";

/** Written into the bundle by Lovable's tool from src/lib/mcp, read there. */
const GENERATED = new Set(["supabase/functions/mcp/index.ts"]);

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory())
      return /^(__tests__|_vendor|fixtures|testing|node_modules)$/.test(
        entry.name,
      )
        ? []
        : walk(path);
    return /\.tsx?$/.test(path) &&
      !/\.(test|spec)\.tsx?$/.test(path) &&
      path !== TYPES &&
      !GENERATED.has(path)
      ? [path]
      : [];
  });

const sources = [...walk("src"), ...walk("supabase/functions")].map(
  (file) => [file, readFileSync(file, "utf8")] as const,
);

/** Column lists one file exports and another reads. */
const shared = new Map<string, string>();
const unclear = new Set<string>();
for (const [file, source] of sources)
  for (const [name, text] of constantsIn(file, source)) {
    if (!/^[A-Z][A-Z0-9_]+$/.test(name)) continue;
    if (shared.has(name) && shared.get(name) !== text) unclear.add(name);
    shared.set(name, text);
  }
for (const name of unclear) shared.delete(name);

const types = readFileSync(TYPES, "utf8");
const tables = columnsInTypes(types);
const functions = argumentsInTypes(types);
const uses = sources.map(
  ([file, source]) => [file, databaseUses(file, source, shared)] as const,
);

const missingColumns = (read: typeof uses) =>
  read.flatMap(([file, { columns }]) =>
    columns
      .filter(({ table, column }) => tables.get(table)?.has(column) === false)
      // A column of a draft the owner has not applied yet.
      .filter(({ table, column }) => !awaitedColumns.has(`${table}.${column}`))
      .map(
        ({ line, table, method, column }) =>
          `${file}:${line} ${method} ${table}.${column}`,
      ),
  );

describe("columns the code names", () => {
  const named = (folder: string, method?: string) =>
    uses
      .filter(([file]) => file.startsWith(folder))
      .flatMap(([, { columns }]) => columns)
      .filter((use) => !method || use.method === method).length;

  it("reads the types and finds the queries, on both sides", () => {
    expect(tables.size).toBeGreaterThan(150);
    expect(functions.size).toBeGreaterThan(80);
    // Floors, not counts: a method the reader no longer finds would give 0.
    // A query fewer in the site is no fault.
    for (const [method, least] of [
      ["select", 1000],
      ["eq", 100],
      ["not", 15],
      ["or", 20],
    ] as const)
      expect(named("src/", method), method).toBeGreaterThan(least);
    expect(named("supabase/functions/")).toBeGreaterThan(800);
    expect(named("supabase/functions/", "insert")).toBeGreaterThan(50);
  });

  it("every one exists on its table", () => {
    expect(missingColumns(uses)).toEqual([]);
  });

  // A visitor may not read every column of provider_tests, so a request for
  // all of them is refused. public-score-columns.test.ts reads the star where
  // it is written in the query. This reads it through a named list as well.
  it("no page asks for every column of provider_tests, by a constant either", () => {
    const asks = (file: string, source: string) =>
      databaseUses(file, source, shared).stars.filter(
        ({ table }) => table === "provider_tests",
      );
    expect(
      asks(
        "src/x.ts",
        'const CARD = "id, *"; supabase.from("provider_tests").select(CARD);',
      ),
    ).toHaveLength(1);
    expect(
      sources
        .filter(([file]) => file.startsWith("src/"))
        .flatMap(([file, source]) =>
          asks(file, source).map(({ line }) => `${file}:${line}`),
        ),
    ).toEqual([]);
  });

  it("saved providers are ordered by a column the table has", () => {
    expect(
      uses.some(([, { columns }]) =>
        columns.some(
          ({ table, method, column }) =>
            table === "saved_providers" &&
            method === "order" &&
            column === "created_at",
        ),
      ),
    ).toBe(true);
    expect(tables.get("saved_providers")?.has("created_at")).toBe(true);
  });

  it("every argument belongs to its database function", () => {
    const wrong = uses.flatMap(([file, { args }]) =>
      args
        .filter(({ fn, arg }) => functions.get(fn)?.has(arg) === false)
        .map(({ line, fn, arg }) => `${file}:${line} ${fn}(${arg})`),
    );
    expect(wrong).toEqual([]);
  });

  it("every storage bucket is one a migration makes", () => {
    const migrations = walkSql()
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    const buckets = new Set(
      uses.flatMap(([, { buckets: found }]) => found.map(({ name }) => name)),
    );
    expect(buckets.size).toBeGreaterThan(0);
    expect(
      [...buckets].filter((name) => !migrations.includes(`'${name}'`)),
    ).toEqual([]);
  });

  it("every edge function the site calls has a folder", () => {
    const invoked = new Set(
      uses.flatMap(([, { invokes }]) => invokes.map(({ name }) => name)),
    );
    expect(invoked.size).toBeGreaterThan(5);
    expect(
      [...invoked].filter(
        (name) => !existsSync(`supabase/functions/${name}/index.ts`),
      ),
    ).toEqual([]);
  });
});

function walkSql(): string[] {
  return readdirSync("supabase/migrations")
    .filter((name) => name.endsWith(".sql"))
    .map((name) => `supabase/migrations/${name}`);
}

describe("what the guard can see", () => {
  const read = (source: string) =>
    missingColumns([["example.ts", databaseUses("example.ts", source)]]);

  it.each([
    ["order", '.select("id").order("saved_on")'],
    ["select", '.select("id, provider_id, saved_on")'],
    ["not", '.select("*").not("saved_on", "is", null)'],
    ["or", ".select().or(`saved_on.gt.${day},and(id.eq.1,user_id.is.null)`)"],
    ["insert", '.insert({ provider_id: "x", saved_on: day })'],
    ["update", ".update({ saved_on: null }).eq('id', 1)"],
  ])("a missing column in %s", (method, chain) => {
    expect(read(`await supabase.from("saved_providers")${chain};`)).toEqual([
      `example.ts:1 ${method} saved_providers.saved_on`,
    ]);
  });

  it("a filter added to the query in a later statement", () => {
    expect(
      read(`async function load() {
        let query = supabase.from("saved_providers").select("id");
        if (day) query = query.eq("saved_on", day);
        return await query;
      }`),
    ).toEqual(["example.ts:3 eq saved_providers.saved_on"]);
  });

  it("a column list kept in a constant, and one inside a joined table", () => {
    expect(
      read(`const COLUMNS = "id, " + "saved_on";
        supabase.from("saved_providers").select(COLUMNS);
        supabase.from("saved_comparisons").select("id, saved_providers(id, nope)");`),
    ).toEqual([
      "example.ts:2 select saved_providers.saved_on",
      "example.ts:3 select saved_providers.nope",
    ]);
  });

  it("names, casts, paths and counts in a select list", () => {
    expect(
      selectedColumns("t", "a, b:c, d::text, e->>f, g:h(i), count, *"),
    ).toEqual([
      { table: "t", column: "a" },
      { table: "t", column: "c" },
      { table: "t", column: "d" },
      { table: "t", column: "e" },
      { table: "h", column: "i" },
    ]);
    expect(filteredColumns('a.eq.1,and(b.not.is.null,c.in.("x,d.y"))')).toEqual(
      ["a", "b", "c"],
    );
  });

  it("leaves a bucket and another schema out", () => {
    const { columns, buckets } = databaseUses(
      "example.ts",
      `supabase.storage.from("test-results").update({ a: 1 });
       supabase.schema("private").from("saved_providers").select("nope");`,
    );
    expect(columns).toEqual([]);
    expect(buckets.map(({ name }) => name)).toEqual(["test-results"]);
  });
});

describe("the types beside the live database", () => {
  const live = () =>
    new Map([...tables].map(([name, columns]) => [name, new Set(columns)]));

  it("agree when nothing differs", () => {
    expect(compareColumns(tables, live())).toEqual([]);
  });

  it("name a column lost outside a migration, and one never typed", () => {
    const database = live();
    database.get("saved_providers")!.delete("created_at");
    database.get("saved_providers")!.add("typed_nowhere");
    database.delete("saved_comparisons");
    expect(compareColumns(tables, database)).toEqual([
      "saved_comparisons: in the types, not in the database",
      "saved_providers.created_at: in the types, not in the database",
      "saved_providers.typed_nowhere: in the database, not in the types",
    ]);
  });

  it("reads what psql prints", () => {
    expect(parseLiveColumns("a\tid\tf\na\tname\tf\n\nb_2029\tid\tt\n")).toEqual(
      {
        live: new Map([
          ["a", new Set(["id", "name"])],
          ["b_2029", new Set(["id"])],
        ]),
        partitions: new Set(["b_2029"]),
      },
    );
  });

  it("compares the yearly partitions the types name, and lets the database add one", () => {
    // The types name 16 of them. A query that leaves partitions out made the
    // daily check fail with 16 differences that were none.
    expect(tables.has("user_events_2026")).toBe(true);
    expect(
      readFileSync("scripts/check-types-match-live.mjs", "utf8"),
    ).not.toMatch(/not c\.relispartition/);
    const database = live();
    database.set("user_events_2029", new Set(["id"]));
    expect(
      compareColumns(tables, database, new Set(["user_events_2029"])),
    ).toEqual([]);
    expect(compareColumns(tables, database)).toHaveLength(1);
    database.delete("user_events_2026");
    expect(
      compareColumns(tables, database, new Set(["user_events_2029"])),
    ).toEqual(["user_events_2026: in the types, not in the database"]);
  });
});
