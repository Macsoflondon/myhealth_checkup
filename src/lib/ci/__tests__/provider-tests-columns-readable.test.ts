import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * A migration that adds a column to provider_tests grants it to visitors and
 * members, or says that it is private.
 *
 * Why: the owner's draft docs/access-rules-review-2026-12-31-scores.sql takes
 * the public's read of the whole table away and grants the columns one by one.
 * After it, a new column is refused to visitors until it is granted, and a
 * page that reads it stops working with nothing to say why.
 *
 * In the same migration or a later one:
 *   grant select (new_column) on public.provider_tests to anon, authenticated;
 * or, in the migration that adds it, a comment on a line of its own:
 *   -- private column of provider_tests: new_column
 */
const DIR = "supabase/migrations";
/** The first migration after the last one the draft would grant by itself. */
const FROM = "20270102120500";

interface Migration {
  file: string;
  sql: string;
}

/** The SQL without comments. Text in quotes is kept as it is. */
function withoutComments(sql: string): string {
  let out = "";
  for (let i = 0; i < sql.length;) {
    const two = sql.slice(i, i + 2);
    if (two === "--") {
      const end = sql.indexOf("\n", i);
      i = end < 0 ? sql.length : end;
    } else if (two === "/*") {
      const end = sql.indexOf("*/", i + 2);
      i = end < 0 ? sql.length : end + 2;
      out += " ";
    } else if (sql[i] === "'") {
      const end = sql.indexOf("'", i + 1);
      const next = end < 0 ? sql.length : end + 1;
      out += sql.slice(i, next);
      i = next;
    } else out += sql[i++];
  }
  return out;
}

/** Each statement in one line of single spaces, lower case, without quotes round names. */
const statements = (sql: string): string[] =>
  withoutComments(sql)
    .split(";")
    .map((s) => s.replace(/"/g, "").replace(/\s+/g, " ").trim().toLowerCase());

const ALTERS =
  /\balter table (?:if exists )?(?:only )?(?:public\.)?provider_tests (.*)$/;
/** "add column x", "add column if not exists x", and "add x", which means the same. */
const ADDS = /\badd (?:column )?(?:if not exists )?([a-z_][a-z0-9_]*)/g;
const NOT_A_COLUMN = new Set([
  "constraint",
  "primary",
  "unique",
  "check",
  "foreign",
  "exclude",
  "column",
  "if",
]);

const added = (sql: string): string[] =>
  statements(sql).flatMap((s) => {
    const change = ALTERS.exec(s)?.[1];
    return change
      ? [...change.matchAll(ADDS)]
          .map((m) => m[1]!)
          .filter((name) => !NOT_A_COLUMN.has(name))
      : [];
  });

const granted = (sql: string): string[] =>
  statements(sql).flatMap((s) => {
    const m =
      /\bgrant select \(([^)]*)\) on (?:table )?(?:public\.)?provider_tests to (.*)$/.exec(
        s,
      );
    const roles = (m?.[2] ?? "").split(/[ ,]+/);
    return m && roles.includes("anon") && roles.includes("authenticated")
      ? m[1]!.split(",").map((name) => name.trim())
      : [];
  });

const saidPrivate = (sql: string): string[] =>
  [
    ...sql.matchAll(
      /^-- private column of provider_tests: ([a-z_][a-z0-9_]*)$/gm,
    ),
  ].map((m) => m[1]!);

/** Columns no visitor could read, with the migration that adds each. */
const forgotten = (migrations: readonly Migration[]): string[] =>
  migrations.flatMap(({ file, sql }, i) => {
    const open = new Set([
      ...saidPrivate(sql),
      ...migrations.slice(i).flatMap((later) => granted(later.sql)),
    ]);
    return added(sql)
      .filter((column) => !open.has(column))
      .map((column) => `${file}: ${column}`);
  });

const migrations: Migration[] = readdirSync(DIR)
  .filter((file) => file.endsWith(".sql") && file.slice(0, 14) >= FROM)
  .sort()
  .map((file) => ({ file, sql: readFileSync(`${DIR}/${file}`, "utf8") }));

describe("a new column of provider_tests is granted, or said to be private", () => {
  it("finds the columns this release adds", () => {
    expect(migrations.flatMap((m) => added(m.sql)).sort()).toEqual(
      expect.arrayContaining([
        "biomarker_count_qualifier",
        "earlier_slugs",
        "food_count",
      ]),
    );
  });

  it("every migration does", () => {
    expect(forgotten(migrations)).toEqual([]);
  });

  const grant =
    "grant select (a, b) on public.provider_tests to anon, authenticated;";
  const add =
    "alter table public.provider_tests add column if not exists b int;";

  it("one that forgets fails, however the column is added", () => {
    for (const sql of [
      add,
      'ALTER TABLE ONLY "public"."provider_tests"\n  ADD COLUMN "b" int;',
      "alter table provider_tests add b int;",
      "do $$ begin alter table public.provider_tests add column b int; end $$;",
      `${add}\n-- ${grant}`,
      `${add} grant select (a) on public.provider_tests to anon, authenticated;`,
      `${add} grant select (b) on public.provider_tests to anon;`,
      `${add} grant select (b) on public.providers to anon, authenticated;`,
      `${add}\n-- private column of provider_tests: c`,
    ])
      expect(forgotten([{ file: "new.sql", sql }]), sql).toEqual([
        "new.sql: b",
      ]);
    // A grant that runs before the column exists is not one.
    expect(
      forgotten([
        { file: "1.sql", sql: grant },
        { file: "2.sql", sql: add },
      ]),
    ).toEqual(["2.sql: b"]);
  });

  it("one that grants it, now or later, or says it is private, passes", () => {
    expect(forgotten([{ file: "1.sql", sql: `${add}\n${grant}` }])).toEqual([]);
    expect(
      forgotten([
        { file: "1.sql", sql: add },
        { file: "2.sql", sql: grant },
      ]),
    ).toEqual([]);
    expect(
      forgotten([
        {
          file: "1.sql",
          sql: `-- private column of provider_tests: b\n${add}`,
        },
      ]),
    ).toEqual([]);
    expect(
      forgotten([
        {
          file: "1.sql",
          sql: "alter table public.provider_tests add constraint c check (b > 0), drop column d;",
        },
      ]),
    ).toEqual([]);
  });
});
