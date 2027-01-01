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

  it("fails when a step in the middle of a check does", () => {
    const tools = {
      npm: "exit 0",
      git: 'if [ "$1" = hash-object ]; then echo same; fi',
    };
    // The build wrote no server.
    expect(checks(["build"], {}, tools).code).toBe(1);
  });

  it("fails for a tool that is not installed, and for a name it does not know", () => {
    const { code, said } = checks(["packages"], {}, {});
    expect(said).toContain("NOT RUN: bun is not installed");
    expect(code).toBe(1);
    expect(checks(["type"], {}).code).toBe(2);
  });
}, 60_000);
