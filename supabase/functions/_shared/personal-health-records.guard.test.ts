// Stage 1 gate: no function may write health_queries or read
// biomarker_readings history while PERSONAL_HEALTH_RECORDS_ENABLED is false.
// The functions call Supabase from inside Deno.serve, so this test checks the
// source: every access to those tables must sit inside a
// canUsePersonalHealthRecordHistory(...) guard, and that guard is false in
// stage 1 (personal-health-records.test.ts).
import { strict as assert } from "node:assert";
import { canUsePersonalHealthRecordHistory } from "./personal-health-records.ts";

const FUNCTIONS = [
  "ai-human-context",
  "blood-test-analysis",
  "hidden-gap-detector",
];
// fhir-export hands a member their own record on request. It is not history
// kept by an AI tool, and the database holds it to the member's consent.
const OWN_EXPORT = "fhir-export/index.ts";
// Every mention in code: a name kept in a constant or an address counts too.
const GATED_TABLES =
  /(?:\.from\(\s*)?["'`/](?:health_queries|biomarker_readings)\b/g;
const GUARD = "canUsePersonalHealthRecordHistory(";

/** Line numbers of the accesses that no guard holds. */
function ungated(src: string): number[] {
  return [...src.matchAll(GATED_TABLES)]
    .filter((m) => {
      const before = src.slice(0, m.index);
      const at = before.lastIndexOf(GUARD);
      const since = before.slice(at);
      // The guard opens the block or ternary that holds the access: once a
      // block has closed or a statement has ended, it holds nothing more.
      return (
        !m[0].startsWith(".from(") ||
        at < 0 ||
        before.slice(0, at).trimEnd().endsWith("!") ||
        /[};]|\|\||\?\?/.test(since) ||
        // The other half of a ternary runs when the guard says no.
        /\s\?\s[^]*\s:\s/.test(since)
      );
    })
    .map((m) => src.slice(0, m.index).split("\n").length);
}

const root = new URL("../", import.meta.url);
function sources(dir = ""): string[] {
  return [...Deno.readDirSync(new URL(dir || ".", root))].flatMap((entry) => {
    const path = `${dir}${entry.name}`;
    if (entry.isDirectory)
      return /^(_vendor|node_modules|testing)$/.test(entry.name)
        ? []
        : sources(`${path}/`);
    return entry.name.endsWith(".ts") && !/[._]test\.ts$/.test(entry.name)
      ? [path]
      : [];
  });
}
const read = (path: string) => Deno.readTextFileSync(new URL(path, root));

Deno.test("each AI tool imports the shared stage 1 flag", () => {
  for (const fn of FUNCTIONS)
    assert.ok(
      read(`${fn}/index.ts`).includes(
        'from "../_shared/personal-health-records.ts"',
      ),
      fn,
    );
});

Deno.test("no function reads or writes health history outside the gate", () => {
  const files = sources();
  assert.ok(files.length > 100, `only ${files.length} files were read`);
  assert.ok(files.includes(OWN_EXPORT));
  assert.deepEqual(
    files
      .filter((path) => path !== OWN_EXPORT)
      .flatMap((path) => ungated(read(path)).map((line) => `${path}:${line}`)),
    [],
  );
});

Deno.test("stage 1 guard is false for signed-in and guest callers", () => {
  assert.equal(canUsePersonalHealthRecordHistory("user-id"), false);
  assert.equal(canUsePersonalHealthRecordHistory(null), false);
});

Deno.test("the guard test catches an access the gate does not hold", () => {
  const insert = 'await db.from("health_queries").insert({});';
  assert.deepEqual(ungated(`if (${GUARD}id)) {\n  ${insert}\n}`), []);
  assert.deepEqual(ungated(insert), [1]);
  assert.deepEqual(ungated(`if (${GUARD}id)) {\n  note();\n}\n${insert}`), [4]);
  assert.deepEqual(ungated(`if (!${GUARD}id)) {\n  ${insert}\n}`), [2]);
  const read = 'db.from("biomarker_readings")';
  assert.deepEqual(ungated(`${GUARD}id) ? ${read} : none`), []);
  assert.deepEqual(ungated(`${GUARD}id) ? none : ${read}`), [1]);
  assert.deepEqual(ungated(`${GUARD}id) || ${read}`), [1]);
  assert.deepEqual(ungated('const TABLE = "health_queries";'), [1]);
  assert.deepEqual(ungated("fetch(`${url}/rest/v1/health_queries`)"), [1]);
});
