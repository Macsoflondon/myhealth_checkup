#!/usr/bin/env node
/**
 * Runs the browser tests, judges the result and writes the job summary. One
 * step does both, so no step has to hide the tests' own failure.
 *
 * On a pull request the pages read the live database, which gets the pull
 * request's migrations only after the merge. A test that failed after the
 * database said it has no such column, table or function is listed as "needs
 * the migrations": not passed, not proven. The full run on main proves it.
 * That holds only for an object a migration of the pull request names. One
 * nobody adds is a fault, and so is a test that never ran. Any other failure
 * fails the job, and on main every failure does.
 *
 * Usage: node scripts/browser-test-verdict.mjs <command that runs the tests>
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { sqlStatements } from "./lib/sql-statements.mjs";
import { ANNOTATION } from "../tests/e2e/helpers/missing-objects-shared.mjs";

/**
 * The names in the database's sentence about an object it does not have. None
 * for another sentence with the same code: "operator does not exist: text =
 * uuid" and "missing FROM-clause entry" are faults no migration mends.
 *
 * @param {string} reason the code and the database's sentence
 * @returns {string[]}
 */
export function missingNames(reason) {
  const found = [
    /^42703 column (\S+) does not exist/,
    /^42703 column (\S+) of relation \S+ does not exist/,
    /^42P01 relation (\S+) does not exist/,
    /^42883 function ([^\s(]+)\(.*does not exist/,
    /^PGRST202 Could not find the function ([^\s(]+)/,
    /^PGRST204 Could not find the (\S+) column/,
    /^PGRST205 Could not find the table (\S+)/,
    /^PGRST200 Could not find a relationship between (\S+) and (\S+)/,
  ]
    .map((sentence) => sentence.exec(reason))
    .find(Boolean);
  return (found?.slice(1) ?? []).map((name) =>
    name.replace(/["']/g, "").split(".").at(-1),
  );
}

/**
 * The names that migrations bring into schema public: what they create, add or
 * rename, with the columns listed there. A name that stands only in a comment,
 * a text, a function's body, a drop or another schema is brought in by nobody.
 *
 * @param {string} sql
 * @returns {Set<string>} in lower case
 */
export function addedNames(sql) {
  const names = new Set();
  const read = (part) => {
    for (const { text, strings, bodies } of sqlStatements(part)) {
      // Not anchored: inside a DO block a statement follows "begin" or "then".
      const made =
        /\bcreate (?:or replace )?(?:unlogged )?(?:(?:materialized |recursive )?view|table|function)\b.*|\balter (?:table|view|function|materialized view)\b.*\b(?:add|rename)\b.*/i.exec(
          text,
        );
      const makesFunction = /^create (?:or replace )?function\b/i.test(text);
      for (const word of made?.[0]
        .toLowerCase()
        .replaceAll('"', "")
        // "private.x" is not public.x. An alias ("t.x") names a column.
        .replace(
          /\b(?:private|auth|storage|vault|cron|net|extensions|pg_catalog|information_schema)\.\w+/g,
          " ",
        )
        .match(/\w+/g) ?? [])
        names.add(word);
      if (!makesFunction) bodies.forEach(read);
      if (/\bexecute\b/i.test(text)) strings.forEach(read);
    }
  };
  read(sql);
  return names;
}

/**
 * @param {any} report
 * @param {string} event
 * @param {string} added the SQL of the migrations the pull request adds
 */
export function judge(report, event, added = "") {
  const names = addedNames(added);
  const isAdded = (reason) =>
    missingNames(reason).some((name) => names.has(name.toLowerCase()));
  const failed = [];
  const waiting = [];
  const notRun = [];
  const count = { passed: 0, flaky: 0, skipped: 0 };
  const visit = (suite) => {
    for (const spec of suite.specs ?? [])
      for (const test of spec.tests) {
        const name = `${spec.file}: ${spec.title}`;
        if (test.status === "expected") count.passed += 1;
        else if (test.status === "flaky") count.flaky += 1;
        else if (test.status === "skipped") {
          // A test that asks to be skipped expects it. One that was cut off,
          // or that waited for a set-up that broke, still expects to pass.
          if (test.expectedStatus === "skipped") count.skipped += 1;
          else notRun.push(name);
        } else {
          // Every try must have met the missing object. One try that failed
          // without it has some other fault.
          const reasons = test.results.map((result) =>
            (result.annotations ?? [])
              .filter(({ type }) => type === ANNOTATION)
              .map(({ description }) => description),
          );
          const all = [...new Set(reasons.flat())];
          const error = test.results.at(-1)?.error?.message ?? "";
          if (
            reasons.length > 0 &&
            reasons.every((list) => list.length > 0) &&
            (event !== "pull_request" || all.every(isAdded))
          )
            waiting.push({ name, error, reasons: all });
          else
            failed.push({
              name,
              error,
              // Said beside the failure, so nobody waits for a merge to mend it.
              unknown: all.filter((reason) => !isAdded(reason)),
            });
        }
      }
    for (const child of suite.suites ?? []) visit(child);
  };
  for (const suite of report.suites ?? []) visit(suite);
  // A spec that does not load is an error of the whole run, not of a test.
  const errors = (report.errors ?? []).map((error) => error.message ?? "error");
  const ran = count.passed + count.flaky + failed.length + waiting.length;
  const ok =
    ran > 0 &&
    failed.length === 0 &&
    notRun.length === 0 &&
    errors.length === 0 &&
    (waiting.length === 0 || event === "pull_request");
  return { ok, ran, failed, waiting, notRun, errors, ...count };
}

/**
 * The migrations a pull request adds. GitHub checks out the merge of the pull
 * request into main, so its first parent is main (fetch-depth: 2 in e2e.yml).
 */
function addedMigrations() {
  const git = spawnSync(
    "git",
    [
      "diff",
      "--no-renames",
      "--name-only",
      "--diff-filter=A",
      "HEAD^1",
      "HEAD",
      "--",
      "supabase/migrations/*.sql",
    ],
    { encoding: "utf8" },
  );
  if (git.status !== 0)
    throw new Error(
      `the pull request's migrations could not be read: ${git.stderr}`,
    );
  return git.stdout
    .split("\n")
    .filter(Boolean)
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
}

/** @param {ReturnType<typeof judge>} result @param {string} event */
export function summary(result, event) {
  const { ok, ran, failed, waiting, notRun, errors } = result;
  const { passed, flaky, skipped } = result;
  const clean = (text) =>
    text
      // Playwright colours its messages.
      // eslint-disable-next-line no-control-regex
      .replace(/\u001b\[[0-9;]*m/g, "")
      .replace(/[\r\n`]+/g, " ")
      .slice(0, 300);
  const lines = [
    `## Browser tests: ${ok ? (waiting.length ? "no fault found, not all proven" : "passed") : "failed"}`,
    "",
    `${passed} passed, ${flaky} passed on the second try, ${skipped} skipped, ${failed.length} failed, ${notRun.length} never ran, ${waiting.length} need the migrations.`,
  ];
  if (ran === 0) lines.push("", "No test ran.");
  if (errors.length) lines.push("", "### The run itself failed", "");
  for (const message of errors) lines.push(`- \`${clean(message)}\``);
  if (failed.length) lines.push("", "### Failed", "");
  for (const { name, error, unknown } of failed) {
    lines.push(`- ${name}: \`${clean(error)}\``);
    if (unknown.length)
      lines.push(
        `  - The live database lacks this, and no migration here adds it: \`${clean(unknown.join("; "))}\``,
      );
  }
  if (notRun.length) lines.push("", "### Never ran", "");
  for (const name of notRun) lines.push(`- ${name}`);
  if (waiting.length) {
    lines.push(
      "",
      "### Needs the migrations",
      "",
      event === "pull_request"
        ? "These tests did not pass. The live database lacks something this branch adds, so nobody can prove them before the merge. The run on main must pass them."
        : "The live database still lacks something this commit reads. Check that its migrations ran, then run this job again.",
      "",
    );
    for (const { name, error, reasons } of waiting)
      lines.push(
        `- ${name}: \`${clean(reasons.join("; "))}\``,
        `  - How it failed: \`${clean(error)}\``,
      );
  }
  return `${lines.join("\n")}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const file = "test-results/results.json";
  const event = process.env.GITHUB_EVENT_NAME ?? "";
  const [command, ...args] = process.argv.slice(2);
  if (!command) {
    console.error("Name the command that runs the browser tests.");
    process.exit(1);
  }
  // An older result must not be judged in place of this run's.
  rmSync(file, { force: true });
  const run = spawnSync(command, args, { stdio: "inherit" });
  if (!existsSync(file)) {
    console.error(`${file} is not there: the browser tests did not finish.`);
    process.exit(1);
  }
  const result = judge(
    JSON.parse(readFileSync(file, "utf8")),
    event,
    event === "pull_request" ? addedMigrations() : "",
  );
  // Playwright ends with 1 when a test failed and with 0 when none did. Any
  // other end (stopped, killed) is a run nobody can judge.
  const expected = result.failed.length || result.waiting.length ? 1 : 0;
  if (run.status !== expected) {
    result.ok = false;
    result.errors.push(
      `the test command ended with ${run.status ?? run.signal}`,
    );
  }
  const text = summary(result, event);
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  process.exit(result.ok ? 0 : 1);
}
