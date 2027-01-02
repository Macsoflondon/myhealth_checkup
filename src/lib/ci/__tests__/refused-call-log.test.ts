/**
 * Anyone can send refused calls without end. A function that writes a
 * protected_call_log row for each lets one caller fill the log, so a refusal
 * goes through logRefusedCall (one an hour for each network and function).
 * The two named here limit how many attempts they read, and log each one.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const ROOT = "supabase/functions";
const LIMIT_THEIR_ATTEMPTS = [
  "admin-recovery/index.ts",
  "mfa-recovery/index.ts",
];

const files = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "_vendor" ? [] : files(path);
    return path.endsWith(".ts") && !/[._]test\.ts$/.test(path) ? [path] : [];
  });

/** A logProtectedCall whose status is anything but the word "allowed". */
const logsRefusalsUnbounded = (source: string): boolean =>
  // A body handed over in a variable cannot be read, so it counts too.
  [
    ...source.matchAll(
      /(?<!function )\blogProtectedCall\((?:\{([\s\S]*?)\}\s*\)|\s*\w)/g,
    ),
  ].some(([, body = ""]) => !/status:\s*"allowed"/.test(body));

it("the guard sees a refusal logged for every call", () => {
  expect(
    logsRefusalsUnbounded(
      'await logProtectedCall({ functionName: "x", status: ok ? "allowed" : "denied" });',
    ),
  ).toBe(true);
  expect(logsRefusalsUnbounded("await logProtectedCall(entry);")).toBe(true);
  expect(
    logsRefusalsUnbounded(
      'await logProtectedCall({ functionName: "x", status: "allowed", req });',
    ),
  ).toBe(false);
});

it("no function logs every refused call", () => {
  const found = files(ROOT)
    .map((path) => relative(ROOT, path).replaceAll("\\", "/"))
    .filter((path) => path !== "_shared/audit.ts")
    .filter((path) =>
      logsRefusalsUnbounded(readFileSync(join(ROOT, path), "utf8")),
    );
  expect(found.sort()).toEqual(LIMIT_THEIR_ATTEMPTS);
});

it("the log is never written past the shared helper", () => {
  const writers = files(ROOT).filter((path) =>
    /from\("protected_call_log"\)(?:\s+as\s+\w+\))?\s*\.\s*insert/.test(
      readFileSync(path, "utf8"),
    ),
  );
  expect(writers.map((path) => relative(ROOT, path))).toEqual([
    "_shared/audit.ts",
  ]);
});
