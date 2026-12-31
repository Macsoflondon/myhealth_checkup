import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain scripts without types
import { judge, summary } from "../../../../scripts/browser-test-verdict.mjs";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain scripts without types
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
const test = (title: string, status: string, ...tries: object[][]) => ({
  file: "a.spec.ts",
  title,
  tests: [{ status, results: tries.map((annotations) => ({ annotations })) }],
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
      { ok: false, failed: ["a.spec.ts: menu"] },
    );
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

describe("a missing database object", () => {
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

  it("judges every run, and starts the server with the preload", () => {
    const run = workflow.indexOf("id: tests");
    const verdict = workflow.indexOf(
      "      - name: Judge the result\n        run: node scripts/browser-test-verdict.mjs\n",
    );
    expect(run).toBeGreaterThan(0);
    expect(verdict).toBeGreaterThan(run);
    expect(workflow.match(/continue-on-error/g)).toHaveLength(1);
    expect(workflow).toContain(
      "NODE_OPTIONS: --import ./tests/e2e/helpers/missing-objects.mjs",
    );
    expect(readFileSync("playwright.config.ts", "utf8")).toContain(
      '["json", { outputFile: "test-results/results.json" }]',
    );
  });
});
