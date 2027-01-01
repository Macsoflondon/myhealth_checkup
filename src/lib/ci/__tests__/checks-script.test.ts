// @vitest-environment node
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * scripts/checks.sh, which the workflows call, in a folder with suites and
 * tools of our own. A check that fails, stops half way or cannot run must
 * never end as a pass.
 */
const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function checks(
  names: string[],
  suites: Record<string, string>,
  tools: Record<string, string> = { psql: "exit 0" },
  before = ":",
) {
  const dir = mkdtempSync(join(tmpdir(), "checks-"));
  made.push(dir);
  mkdirSync(join(dir, "scripts/sql-tests"), { recursive: true });
  mkdirSync(join(dir, "tools"));
  cpSync("scripts/checks.sh", join(dir, "scripts/checks.sh"));
  for (const [name, text] of Object.entries(suites))
    writeFileSync(join(dir, `scripts/sql-tests/run-${name}.sh`), text);
  for (const [name, text] of Object.entries(tools))
    writeFileSync(join(dir, "tools", name), `#!/bin/sh\n${text}\n`, {
      mode: 0o755,
    });
  spawnSync("bash", ["-c", before], { cwd: dir });
  const run = spawnSync("bash", [join(dir, "scripts/checks.sh"), ...names], {
    encoding: "utf8",
    env: { PATH: `${join(dir, "tools")}:/usr/bin:/bin` },
  });
  return { code: run.status, said: run.stdout + run.stderr };
}
const good = 'echo "ok: one"\necho "ALL PASSED"\n';

describe("the SQL suites", () => {
  it("pass when each reached its end, and leave the replay to its own check", () => {
    const { code, said } = checks(["sql"], {
      a: good,
      b: good,
      "preview-replay": "exit 1",
    });
    expect(said).toContain("2 suites passed.");
    expect(code).toBe(0);
  });

  it.each([
    ["ends with 1", "echo ALL PASSED\nexit 1", "failed"],
    [
      "prints a failure and ends with 0",
      `echo "psql:a.sql:3: ERROR:  no such table"\n${good}`,
      "printed a failure and ended with 0",
    ],
    ["stops half way", 'echo "ok: one"', "did not reach its end"],
    ["prints nothing", "", "did not reach its end"],
  ])("fail when one %s, and the others still run", (_, text, words) => {
    const { code, said } = checks(["sql"], { a: text, b: good });
    expect(said).toContain(`The a suite ${words}.`);
    expect(said).toContain("::group::b");
    expect(said).toContain("FAILED: sql");
    expect(code).toBe(1);
  });

  it("fail when no server answers", () => {
    const { code, said } = checks(["sql"], { a: good }, { psql: "exit 2" });
    expect(said).toContain("no PostgreSQL server answers");
    expect(code).toBe(1);
  });
});

describe("the script", () => {
  it("runs every check it was given, and fails when one did", () => {
    const tools = {
      node: 'echo "node $*"\ncase "$*" in *grants*) exit 1;; esac',
    };
    const { code, said } = checks(["grants", "migrations"], {}, tools);
    expect(said).toContain("node scripts/check-migration-parity.mjs");
    expect(said).toContain("FAILED: grants\n");
    expect(code).toBe(1);
    expect(checks(["migrations"], {}, tools).code).toBe(0);
  });

  it.each([
    ["a whole build", "", 0],
    ["a build without its server", "rm .output/server/index.mjs", 1],
    ["a build that changed a committed file", "echo new >> written.ts", 1],
    ["a build that failed", "exit 1", 1],
  ])("%s", (_, then, code) => {
    const npm = `mkdir -p .output/server .output/public/assets
touch .output/server/index.mjs .output/public/robots.txt .output/public/assets/a.js
${then}`;
    // A change of your own, made before the build, is not the build's.
    const before = `git init -q; echo old > written.ts; git add written.ts; echo mine >> written.ts`;
    const { code: ended, said } = checks(["build"], {}, { npm }, before);
    expect(ended, said).toBe(code);
  });

  it("fails for a tool that is not installed, and for a name it does not know", () => {
    const { code, said } = checks(["packages"], {}, {});
    expect(said).toContain("NOT RUN: bun is not installed");
    expect(code).toBe(1);
    expect(checks(["type"], {}).code).toBe(2);
  });
}, 60_000);
