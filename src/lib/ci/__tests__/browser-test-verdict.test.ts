import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  addedNames,
  judge as judgeRun,
  missingNames,
  summary,
} from "../../../../scripts/browser-test-verdict.mjs";
import { missingObject } from "../../../../tests/e2e/helpers/missing-objects-shared.mjs";

/**
 * A pull request that adds a column cannot pass a browser test that reads it:
 * the live database gets the column at the merge. Only that is excused, only
 * on a pull request, and never as a pass.
 */
const missing = {
  type: "needs the migrations",
  description: "42703 column in_stock does not exist",
};
/** The SQL of the migrations the pull request adds. */
const ADDED = "alter table public.tests add column in_stock boolean;";
const judge = (run: object, event: string, added = ADDED) =>
  judgeRun(run, event, added);
const test = (title: string, status: string, ...tries: object[][]) => ({
  file: "a.spec.ts",
  title,
  tests: [
    {
      status,
      expectedStatus: "passed",
      results: tries.map((annotations) => ({
        annotations,
        error: { message: "\u001b[31mExpected: 200\u001b[39m" },
      })),
    },
  ],
});
const report = (...specs: object[]) => ({ suites: [{ specs }], errors: [] });
const passed = test("opens", "expected", []);

describe("the verdict on a browser test run", () => {
  it("passes a clean run", () => {
    expect(judge(report(passed), "pull_request").ok).toBe(true);
  });

  it("does not fail a pull request for a column only the merge adds, and says it is not proven", () => {
    const run = report(
      passed,
      test("stock", "unexpected", [missing], [missing]),
    );
    const result = judge(run, "pull_request");
    expect(result).toMatchObject({ ok: true, passed: 1, failed: [] });
    expect(result.waiting).toHaveLength(1);
    const text = summary(result, "pull_request");
    expect(text).toContain("no fault found, not all proven");
    expect(text).toContain("These tests did not pass");
    expect(text).toContain("column in_stock does not exist");
  });

  it("fails the same run on main", () => {
    const run = report(test("stock", "unexpected", [missing]));
    expect(judge(run, "push").ok).toBe(false);
  });

  it("fails for any other fault, also beside an excused one", () => {
    const other = test("menu", "unexpected", [], []);
    const excused = test("stock", "unexpected", [missing]);
    expect(judge(report(passed, excused, other), "pull_request")).toMatchObject(
      { ok: false, failed: [{ name: "a.spec.ts: menu" }] },
    );
  });

  it("fails for a column no migration of the pull request adds", () => {
    // A misspelt column reads the same as one that waits for the merge.
    const run = report(passed, test("stock", "unexpected", [missing]));
    for (const added of ["", "-- in_stock comes later\nselect 1;"]) {
      const result = judge(run, "pull_request", added);
      expect(result).toMatchObject({ ok: false, waiting: [] });
      expect(summary(result, "pull_request")).toContain(
        "no migration here adds it: `42703 column in_stock does not exist`",
      );
    }
    const both = [
      missing,
      { ...missing, description: "42703 column in_stok does not exist" },
    ];
    expect(
      judge(report(passed, test("stock", "unexpected", both)), "pull_request")
        .ok,
    ).toBe(false);
  });

  it.each([
    ["a comment", "/* in_stock */ select 1; -- in_stock"],
    ["a dropped column", "alter table public.tests drop column in_stock;"],
    [
      "a comment on an object and a text",
      "comment on table t is 'in_stock'; select 'in_stock';",
    ],
    [
      "a function's body",
      "create or replace function public.f() returns int language sql as $$ select in_stock from t $$;",
    ],
    ["a longer word", "alter table t add column in_stock_note text;"],
    ["another schema", "create table private.in_stock (id int);"],
    ["a question", "select in_stock from public.tests;"],
  ])("fails for a column that the migrations only mention: %s", (_, added) => {
    const run = report(passed, test("stock", "unexpected", [missing]));
    expect(judge(run, "pull_request", added)).toMatchObject({
      ok: false,
      waiting: [],
    });
  });

  it("knows what migrations bring in, however they write it", () => {
    const names = addedNames(`
      create table if not exists public."Facts" (id uuid, note text);
      create or replace view public.listing with (security_invoker = true) as
        select t.in_stock, lower(x) as shown from public.tests t;
      ALTER TABLE tests ADD COLUMN IF NOT EXISTS Price_Read numeric;
      alter table tests rename column old_one to new_one;
      create function public.counts(p_from date) returns table (day date, total int)
        language plpgsql as $$ declare hidden int; begin select wrong into hidden;
          create temp table passing (wrong int); create table made_when_called (hidden int); end $$;
      do $$ begin
        if true then alter table tests add column guarded int; end if;
        execute 'create view public.dynamic as select 1 as made_up';
      end $$;`);
    for (const name of ["facts", "note", "listing", "in_stock", "shown"])
      expect(names).toContain(name);
    for (const name of ["price_read", "new_one", "counts", "p_from", "total"])
      expect(names).toContain(name);
    for (const name of ["guarded", "dynamic", "made_up"])
      expect(names).toContain(name);
    for (const name of ["hidden", "wrong", "made_when_called"])
      expect(names).not.toContain(name);
  });

  it("fails when a test never ran, and lets a chosen skip pass", () => {
    // Playwright calls both "skipped": a test behind a set-up that broke, or
    // cut off, still expects to pass.
    const cutOff = test("second", "skipped", []);
    const result = judge(report(passed, cutOff), "pull_request");
    expect(result).toMatchObject({ ok: false, notRun: ["a.spec.ts: second"] });
    expect(summary(result, "pull_request")).toContain("### Never ran");
    const chosen = {
      ...cutOff,
      tests: [{ ...cutOff.tests[0]!, expectedStatus: "skipped" }],
    };
    expect(judge(report(passed, chosen), "pull_request")).toMatchObject({
      ok: true,
      skipped: 1,
    });
  });

  it("shows how each test failed, so another fault beside a missing column is seen", () => {
    const run = report(test("stock", "unexpected", [missing]));
    const text = summary(judge(run, "pull_request"), "pull_request");
    expect(text).toContain("How it failed: `Expected: 200`");
  });

  it("fails when one try failed without a missing object", () => {
    const run = report(test("stock", "unexpected", [missing], []));
    expect(judge(run, "pull_request").ok).toBe(false);
  });

  it("fails a run in which nothing ran, or that broke before the tests", () => {
    expect(judge(report(), "pull_request").ok).toBe(false);
    const broken = { ...report(passed), errors: [{ message: "no such file" }] };
    expect(judge(broken, "pull_request").ok).toBe(false);
  });
});

describe("the command", () => {
  /** A made-up pull request: main, then a merge that adds one migration. */
  function run(script: string, event = "pull_request") {
    const dir = mkdtempSync(join(tmpdir(), "browser-verdict-"));
    try {
      const git = (...args: string[]) =>
        spawnSync(
          "git",
          [
            "-c",
            "commit.gpgsign=false",
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@example.test",
            ...args,
          ],
          { cwd: dir, encoding: "utf8" },
        );
      git("init", "-q");
      git("commit", "-q", "--allow-empty", "-m", "main");
      mkdirSync(join(dir, "supabase/migrations"), { recursive: true });
      writeFileSync(join(dir, "supabase/migrations/1_stock.sql"), ADDED);
      git("add", ".");
      git("commit", "-q", "-m", "merge");
      mkdirSync(join(dir, "test-results"));
      // Left by an earlier run.
      const file = "test-results/results.json";
      writeFileSync(join(dir, file), JSON.stringify(report(passed)));
      writeFileSync(
        join(dir, "waiting.json"),
        JSON.stringify(report(passed, test("stock", "unexpected", [missing]))),
      );
      writeFileSync(join(dir, "passed.json"), JSON.stringify(report(passed)));
      const done = spawnSync(
        "node",
        [
          join(process.cwd(), "scripts/browser-test-verdict.mjs"),
          ...["bash", "-c", script.replaceAll("RESULT", file)],
        ],
        {
          cwd: dir,
          encoding: "utf8",
          env: {
            ...process.env,
            GITHUB_EVENT_NAME: event,
            GITHUB_STEP_SUMMARY: "",
          },
        },
      );
      return done.status;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it("passes a clean run, and one that waits for its own migration", () => {
    expect(run("cp passed.json RESULT")).toBe(0);
    expect(run("cp waiting.json RESULT; exit 1")).toBe(0);
    expect(run("cp waiting.json RESULT; exit 1", "push")).toBe(1);
  });

  it("fails without a result of this run, or with half of one", () => {
    expect(run("true")).toBe(1);
    expect(run("echo '{\"suites\": [' > RESULT")).toBe(1);
  });

  it("fails a run that was stopped, whatever its result file says", () => {
    expect(run("cp waiting.json RESULT; exit 130")).toBe(1);
    expect(run("cp waiting.json RESULT; kill -9 $$")).toBe(1);
    expect(run("cp passed.json RESULT; exit 1")).toBe(1);
  });
}, 60_000);

describe("a missing database object", () => {
  it.each([
    ["42703 column v.in_stock does not exist", ["in_stock"]],
    ['42703 column "in_stock" does not exist', ["in_stock"]],
    ['42P01 relation "public.facts" does not exist', ["facts"]],
    ["42883 function public.f(text) does not exist", ["f"]],
    [
      "PGRST202 Could not find the function public.f(a, b) in the schema cache",
      ["f"],
    ],
    [
      "PGRST202 Could not find the function public.f without parameters in the schema cache",
      ["f"],
    ],
    [
      "PGRST204 Could not find the 'c' column of 't' in the schema cache",
      ["c"],
    ],
    ["PGRST205 Could not find the table 'public.t' in the schema cache", ["t"]],
    [
      "PGRST200 Could not find a relationship between 'a' and 'b' in the schema cache",
      ["a", "b"],
    ],
    // Faults with the same codes that no migration mends.
    ["42883 operator does not exist: text = uuid", []],
    ['42P01 missing FROM-clause entry for table "t"', []],
  ])("%s", (reason, names) => {
    expect(missingNames(reason)).toEqual(names);
  });

  const read = (status: number, body: string, path = "/rest/v1/x") =>
    missingObject(`https://db.test${path}`, status, async () => body);

  it("is a column, table or function the database names as missing", async () => {
    for (const [status, code] of [
      [400, "42703"],
      [404, "PGRST205"],
      [404, "PGRST202"],
    ] as const)
      expect(await read(status, `{"code":"${code}","message":"m"}`)).toBe(
        `${code} m`,
      );
  });

  it("is not a refusal, a timeout, an outage or another service's 404", async () => {
    expect(await read(401, '{"code":"42501","message":"m"}')).toBeNull();
    expect(await read(400, '{"code":"22P02","message":"m"}')).toBeNull();
    expect(await read(500, '{"code":"57014","message":"m"}')).toBeNull();
    expect(await read(404, "<html>")).toBeNull();
    expect(
      await read(404, '{"code":"42P01","message":"m"}', "/functions/v1/x"),
    ).toBeNull();
  });
});

describe("the browser test workflow", () => {
  const workflow = readFileSync(".github/workflows/e2e.yml", "utf8");

  it("runs the tests through the judge, and starts the server with the preload", () => {
    expect(workflow).toContain(
      "run: node scripts/browser-test-verdict.mjs bunx playwright test --project=${{ matrix.project }}\n",
    );
    expect(workflow).toContain(
      "NODE_OPTIONS: --import ./tests/e2e/helpers/missing-objects.mjs",
    );
    // The commit before the merge says which migrations are new.
    expect(workflow).toContain("fetch-depth: 2");
    expect(readFileSync("playwright.config.ts", "utf8")).toContain(
      '["json", { outputFile: "test-results/results.json" }]',
    );
  });
});
