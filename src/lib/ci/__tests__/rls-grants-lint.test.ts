import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * scripts/check-rls-grants.mjs, run on one migration at a time. Until
 * 30/12/2026 it saw only tables written as `create table public.name`.
 */
const SCRIPT = join(process.cwd(), "scripts/check-rls-grants.mjs");
const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function lint(sql: string) {
  const dir = mkdtempSync(join(tmpdir(), "rls-lint-"));
  made.push(dir);
  mkdirSync(join(dir, "supabase/migrations"), { recursive: true });
  writeFileSync(join(dir, "supabase/migrations/20270101000000_x.sql"), sql);
  const run = spawnSync("node", [SCRIPT], { cwd: dir, encoding: "utf8" });
  return { code: run.status, output: run.stdout + run.stderr };
}

const FORMS = [
  "public.notes",
  '"public"."notes"',
  "notes",
  '"notes"',
  "if not exists public.notes",
  'IF NOT EXISTS "notes"',
];

describe("row level security lint", () => {
  it.each(FORMS)("refuses `create table %s` with nothing else", (form) => {
    const { code, output } = lint(`create table ${form} (id int);`);
    expect(output).toContain("public.notes — missing GRANT");
    expect(output).toContain("public.notes — missing ENABLE ROW LEVEL");
    expect(code).toBe(1);
  });

  it.each(FORMS)("accepts `create table %s` with both", (form) => {
    const name = form.replace(/if not exists /i, "");
    const { code, output } = lint(
      `create table ${form} (id int);
       alter table ${name} enable row level security;
       grant select on ${name} to authenticated;`,
    );
    expect(output).toContain("no violations");
    expect(code).toBe(0);
  });

  it("reads a grant that names several tables", () => {
    expect(
      lint(`create table public.a (id int); create table public.b (id int);
            alter table public.a enable row level security;
            alter table public.b enable row level security;
            grant select on table public.a, public.b to authenticated;`).code,
    ).toBe(0);
  });

  it("does not take one table's rules for another's", () => {
    const { code, output } = lint(
      `create table notes (id int);
       alter table notes_old enable row level security;
       grant select on notes_old to authenticated;`,
    );
    expect(output).toContain("public.notes — missing GRANT");
    expect(output).toContain("public.notes — missing ENABLE ROW LEVEL");
    expect(code).toBe(1);
  });

  it.each([
    "/* grant select on notes to authenticated;\nalter table notes enable row level security; */",
    "-- alter table notes enable row level security; grant select on notes to authenticated;",
  ])("does not read a rule that is commented out: %s", (comment) => {
    const { code, output } = lint(`create table notes (id int);\n${comment}`);
    expect(output).toContain("public.notes — missing GRANT");
    expect(output).toContain("public.notes — missing ENABLE ROW LEVEL");
    expect(code).toBe(1);
  });

  it("leaves temporary tables and other schemas alone", () => {
    const { code, output } = lint(
      `create temp table scratch (id int);
       create temporary table if not exists scratch2 (id int);
       create table private.state (id int);
       create table if not exists "private"."state2" (id int);
       -- create table notes (id int);
       select 'CREATE TABLE AS';`,
    );
    expect(output).toContain("no violations");
    expect(code).toBe(0);
  });
});
