import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { sqlStatements } from "../../../../scripts/lib/sql-statements.mjs";

// Supabase applies a migration file as one batch in an implicit transaction.
// psql with --single-transaction, which the local replays use, opens an
// explicit one, so a statement that needs or forbids an explicit transaction
// block passes here and fails on the preview branch and on production. On
// 31/12/2026 a top-level LOCK TABLE did exactly that. Applied migrations are
// history and are not read.
const DIR = resolve(import.meta.dirname, "../../../../supabase/migrations");
const FIRST_CHECKED = "20261231000000";
/**
 * Applied on production already, so it is history and cannot change. It came
 * from Lovable on 31/12/2026 with a begin and a commit of its own.
 */
const APPLIED = new Set([
  "20261231171300_limit_public_ratings_and_categories_reads.sql",
]);

/** Each is matched against one statement, without comments or strings. */
const RULES: [RegExp, string][] = [
  // The word TABLE is optional: "lock public.t" is the same statement.
  [/^lock\b/i, "LOCK TABLE at the top level (put it inside a do block)"],
  [
    /^(?:begin|start transaction|commit|end|rollback|abort|prepare transaction|set transaction)\b/i,
    "its own transaction control",
  ],
  [/^(?:savepoint|release)\b/i, "a savepoint"],
  [
    /^(?:create|drop) (?:unique )?index concurrently\b/i,
    "an index built CONCURRENTLY",
  ],
  [/^reindex\b.*\bconcurrently\b/i, "REINDEX CONCURRENTLY"],
  [
    /^alter table\b.*\bdetach partition\b.*\bconcurrently\b/i,
    "a partition detached CONCURRENTLY",
  ],
  [/^vacuum\b/i, "VACUUM"],
  [/^alter system\b/i, "ALTER SYSTEM"],
  [/^(?:create|drop) (?:database|tablespace)\b/i, "a database or tablespace"],
  [/^copy\b.*\bfrom stdin\b/i, "COPY FROM STDIN, which only psql can feed"],
  [/^\\/, "a psql command"],
];
/** What a do block may not hold, because it runs inside the same batch. */
const IN_DO_BLOCK: [RegExp, string][] = [
  [/(?:^| )(?:commit|rollback)$/i, "a COMMIT or ROLLBACK in a do block"],
  [/\bindex concurrently\b/i, "an index built CONCURRENTLY in a do block"],
];

const faults = (sql: string): string[] =>
  sqlStatements(sql).flatMap(({ text, strings, bodies }) => {
    const found = RULES.filter(([pattern]) => pattern.test(text));
    if (/^do\b/i.test(text))
      // The body of a do block, in dollar signs or in quotes.
      for (const inner of [...bodies, ...strings].flatMap(sqlStatements))
        found.push(
          ...IN_DO_BLOCK.filter(([pattern]) =>
            [
              inner.text,
              // A string is a statement only where execute runs it.
              ...(/\bexecute\b/i.test(inner.text) ? inner.strings : []),
            ].some((part) => pattern.test(part)),
          ),
        );
    return found.map(([, what]) => what);
  });

describe("a migration runs as one batch in an implicit transaction", () => {
  it.each([
    "select 1;\nlock table public.t in share mode;",
    "lock public.t in share mode;",
    "LoCk\n  /* why */ TaBle public.t",
    "begin;",
    "begin work;",
    "begin isolation level serializable;",
    "start transaction;",
    "commit work;",
    "rollback to a;",
    "abort;",
    "savepoint a;",
    "create index concurrently i on t (a);",
    "create unique index concurrently if not exists i on t (a);",
    "drop index concurrently i;",
    "reindex table concurrently t;",
    "alter table a detach partition b concurrently;",
    "-- why\n/* and */ vacuum analyze public.t;",
    "alter system set a = 1;",
    "copy t from stdin;",
    "\\set a 1",
    "do $$ begin perform 1; commit; end $$;",
    "do $$ begin execute 'create index concurrently i on t (a)'; end $$;",
    // What hid a statement from the first version of this guard.
    "-- it costs $$ here\nlock table public.t;\n-- and $$ there",
    "select '-- x'; lock table public.t;",
    "select E'it\\'s'; lock table public.t; select 'a';",
    "/* a /* b */ ' */ lock table public.t; -- '",
    "select '$$'; lock table public.t; select '$$';",
    "select 1 as a$b$; lock table public.t; select 1 as c$b$;",
  ])("refuses %j", (sql) => expect(faults(sql)).toHaveLength(1));

  it.each([
    "do $$\nbegin\n  lock table public.t in share mode;\nend $$;",
    "-- lock table x;\nselect 'vacuum; commit;';",
    "create function f() returns void language plpgsql as $fn1$\nbegin\n  lock table public.t;\nend $fn1$;",
    "create procedure p() language plpgsql as $$ begin commit; end $$;",
    "create function f() returns int language sql begin atomic select case when true then 1 else 2 end; end;",
    "create table locks (id int, begin timestamptz);",
    "refresh materialized view concurrently v;",
    "do $$ begin insert into t values ('commit'); end $$;",
    "comment on column t.\"lock table\" is 'x';",
  ])("allows %j", (sql) => expect(faults(sql)).toEqual([]));

  it("holds for every migration of this pass and later", () => {
    const files = readdirSync(DIR)
      .filter(
        (name) =>
          name.endsWith(".sql") && name >= FIRST_CHECKED && !APPLIED.has(name),
      )
      .sort();
    expect(files.length).toBeGreaterThan(50);
    const bad = files.flatMap((name) =>
      faults(readFileSync(join(DIR, name), "utf8")).map(
        (what) => `${name}: ${what}`,
      ),
    );
    expect(bad).toEqual([]);
  });
});
