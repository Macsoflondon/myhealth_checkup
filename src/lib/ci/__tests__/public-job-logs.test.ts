import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { publicDifferences } from "../../../../scripts/lib/schema-types.mjs";

/**
 * The repository is public, so the logs of its jobs are too. GitHub masks a
 * secret only where the whole of it is printed. These run the checks that
 * hold a secret, or read the live database, and look at what they print.
 */
const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** A folder whose psql says what it is told, in place of a database. */
function withPsql(script: string) {
  const dir = mkdtempSync(join(tmpdir(), "public-log-"));
  made.push(dir);
  mkdirSync(join(dir, "supabase/migrations"), { recursive: true });
  writeFileSync(join(dir, "psql"), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  return dir;
}

function run(script: string, psql: string, cwd?: string) {
  const dir = withPsql(psql);
  const done = spawnSync("node", [join(process.cwd(), "scripts", script)], {
    cwd: cwd ?? dir,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env["PATH"]}`,
      SUPABASE_DB_URL: "postgresql://postgres:made/up%zz@db.example.test/x",
      GITHUB_ACTIONS: "true",
      GITHUB_EVENT_NAME: "schedule",
    },
  });
  return { status: done.status, printed: `${done.stdout}${done.stderr}` };
}

describe("the checks that read the live database", () => {
  // What psql 16 says of an address whose password holds a % or a /.
  const quoted = [
    'psql: error: invalid percent-encoded token: "up%zz"',
    'psql: error: invalid integer value "made" for connection option "port"',
  ];
  it.each(["check-remote-migration-parity.mjs", "check-types-match-live.mjs"])(
    "%s never repeats a piece of the address, and fails",
    (script) => {
      for (const sentence of quoted) {
        const { status, printed } = run(
          script,
          `echo '${sentence}' >&2; exit 2`,
        );
        expect(status).toBe(1);
        expect(printed).toContain("SUPABASE_DB_URL cannot be read");
        expect(printed).not.toMatch(/made|up%zz|example\.test/);
      }
    },
  );

  it("says which kind of failure it was", () => {
    const say = (sentence: string) =>
      run("check-types-match-live.mjs", `echo '${sentence}' >&2; exit 2`)
        .printed;
    expect(
      say(
        'connection to server at "db.x" failed: FATAL: password authentication failed for user "u"',
      ),
    ).toContain("the sign-in was refused");
    expect(
      say('connection to server at "db.x" failed: Connection refused'),
    ).toContain("the server did not answer");
    expect(say("anything else")).toContain("psql ended with 2");
  });

  it("counts what only the live database holds, and names what the types hold", () => {
    const { status, printed } = run(
      "check-types-match-live.mjs",
      "printf 'hidden_table\\tid\\tf\\n'",
      process.cwd(),
    );
    expect(status).toBe(1);
    expect(printed).toContain(
      "provider_tests: in the types, not in the database",
    );
    expect(printed).toContain("1 more in the database, not in the types");
    expect(printed).not.toContain("hidden_table");
    expect(publicDifferences(["a: in the types, not in the database"])).toEqual(
      ["a: in the types, not in the database"],
    );
  });
});
