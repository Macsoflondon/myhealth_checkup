#!/usr/bin/env node
/**
 * Runs the browser tests, judges the result and writes the job summary. One
 * step does both, so no step has to hide the tests' own failure.
 *
 * On a pull request the pages read the live database, which gets the pull
 * request's migrations only after the merge. A test that failed after the
 * database said it has no such column, table or function is listed as "needs
 * the migrations": not passed, not proven. The full run on main proves it.
 * Any other failure fails the job, and on main every failure does.
 *
 * Usage: node scripts/browser-test-verdict.mjs <command that runs the tests>
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { ANNOTATION } from "../tests/e2e/helpers/missing-objects-shared.mjs";

/** @param {any} report @param {string} event */
export function judge(report, event) {
  const failed = [];
  const waiting = [];
  const count = { passed: 0, flaky: 0, skipped: 0 };
  const visit = (suite) => {
    for (const spec of suite.specs ?? [])
      for (const test of spec.tests) {
        if (test.status === "expected") count.passed += 1;
        else if (test.status === "flaky") count.flaky += 1;
        else if (test.status === "skipped") count.skipped += 1;
        else {
          const name = `${spec.file}: ${spec.title}`;
          // Every try must have met the missing object. One try that failed
          // without it has some other fault.
          const reasons = test.results.map((result) =>
            (result.annotations ?? [])
              .filter(({ type }) => type === ANNOTATION)
              .map(({ description }) => description),
          );
          if (reasons.length > 0 && reasons.every((list) => list.length > 0))
            waiting.push({ name, reasons: [...new Set(reasons.flat())] });
          else failed.push(name);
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
    errors.length === 0 &&
    (waiting.length === 0 || event === "pull_request");
  return { ok, ran, failed, waiting, errors, ...count };
}

/** @param {ReturnType<typeof judge>} result @param {string} event */
export function summary(result, event) {
  const { ok, ran, failed, waiting, errors, passed, flaky, skipped } = result;
  const clean = (text) => text.replace(/[\r\n`]+/g, " ").slice(0, 300);
  const lines = [
    `## Browser tests: ${ok ? (waiting.length ? "no fault found, not all proven" : "passed") : "failed"}`,
    "",
    `${passed} passed, ${flaky} passed on the second try, ${skipped} skipped, ${failed.length} failed, ${waiting.length} need the migrations.`,
  ];
  if (ran === 0) lines.push("", "No test ran.");
  if (errors.length) lines.push("", "### The run itself failed", "");
  for (const message of errors) lines.push(`- \`${clean(message)}\``);
  if (failed.length) lines.push("", "### Failed", "");
  for (const name of failed) lines.push(`- ${name}`);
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
    for (const { name, reasons } of waiting)
      lines.push(`- ${name}: \`${clean(reasons.join("; "))}\``);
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
  const result = judge(JSON.parse(readFileSync(file, "utf8")), event);
  // The run failed for a reason its own list does not hold.
  if (run.status !== 0 && !result.failed.length && !result.waiting.length) {
    result.ok = false;
    result.errors.push(`the test command ended with ${run.status}`);
  }
  const text = summary(result, event);
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  process.exit(result.ok ? 0 : 1);
}
