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
//
// One use of transaction control is safe and is allowed: a file that opens
// with BEGIN, ends with COMMIT and holds no other. Everything it does is then
// one transaction, as the batch would have been. Production ran such a file on
// 31/12/2026 (20261231171300, written in the owner's Lovable session). A
// COMMIT anywhere else splits the file: what follows it can fail after the
// first part is kept, with no record that the file ran.
const DIR = resolve(import.meta.dirname, "../../../../supabase/migrations");
const FIRST_CHECKED = "20261231000000";

const TRANSACTION_CONTROL = "its own transaction control";

/** Each is matched against one statement, without comments or strings. */
const RULES: [RegExp, string][] = [
  // The word TABLE is optional: "lock public.t" is the same statement.
  [/^lock\b/i, "LOCK TABLE at the top level (put it inside a do block)"],
  [
    /^(?:begin|start transaction|commit|end|rollback|abort|prepare transaction|set transaction)\b/i,
    TRANSACTION_CONTROL,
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
  [
    /(?:^| )(?:commit|rollback)(?: work)?(?: and (?:no )?chain)?$/i,
    "a COMMIT or ROLLBACK in a do block",
  ],
  [/\bindex concurrently\b/i, "an index built CONCURRENTLY in a do block"],
];

const faults = (sql: string): string[] => {
  const statements = sqlStatements(sql);
  const last = statements.length - 1;
  // BEGIN first, COMMIT last, and no other transaction control between them.
  const wrapped =
    last >= 1 &&
    /^begin$/i.test(statements[0].text) &&
    /^commit$/i.test(statements[last].text);
  return statements.flatMap(({ text, strings, bodies }, at) => {
    const found = RULES.filter(
      ([pattern, what]) =>
        pattern.test(text) &&
        !(wrapped && what === TRANSACTION_CONTROL && (at === 0 || at === last)),
    );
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
};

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
    "do $$ begin perform 1; commit and chain; end $$;",
    "do $$ begin if true then rollback and no chain; end if; end $$;",
    // Inside the pair a do block may not split the file either.
    "begin; do $$ begin perform 1; commit; end $$; commit;",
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
    // One transaction around the whole file, as the owner's sessions write it.
    "begin;\ncreate table t (a int);\ncommit;\n-- Rollback:\n-- begin; drop table t; commit;",
    "-- why\nBEGIN;\nselect 1;\nCOMMIT;",
  ])("allows %j", (sql) => expect(faults(sql)).toEqual([]));

  it("allows BEGIN and COMMIT only around the whole file", () => {
    // A statement after the commit would run outside the transaction.
    expect(faults("begin; select 1; commit; select 2;")).toEqual([
      TRANSACTION_CONTROL,
      TRANSACTION_CONTROL,
    ]);
    // A commit half way splits the file in two.
    expect(faults("begin; select 1; commit; begin; select 2; commit;")).toEqual(
      [TRANSACTION_CONTROL, TRANSACTION_CONTROL],
    );
    expect(faults("begin; select 1; rollback; commit;")).toEqual([
      TRANSACTION_CONTROL,
    ]);
    // A quoted name is not the start of a function's body.
    expect(
      faults(
        'begin; select 1 as "begin atomic"; commit; select 2; end; commit;',
      ),
    ).toEqual([TRANSACTION_CONTROL, TRANSACTION_CONTROL]);
    // The last word must be the plain commit, and nothing may start again.
    expect(faults("begin; select 1; commit and chain;")).toHaveLength(2);
    expect(faults("begin; select 1; end; begin; select 2; commit;")).toEqual([
      TRANSACTION_CONTROL,
      TRANSACTION_CONTROL,
    ]);
    // An opening with options is not the plain pair.
    expect(
      faults("begin isolation level serializable; select 1; commit;"),
    ).toHaveLength(2);
    expect(faults("select 1; commit;")).toHaveLength(1);
    // What the other rules refuse stays refused inside the pair.
    expect(faults("begin; vacuum t; commit;")).toEqual(["VACUUM"]);
  });

  it("holds for every migration of this pass and later", () => {
    const files = readdirSync(DIR)
      .filter((name) => name.endsWith(".sql") && name >= FIRST_CHECKED)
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
