import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  compareMigrationSets,
  formatParityReport,
  parseExclusionRegistry,
  renamePlan,
} from "../../../../scripts/lib/migration-parity-core.mjs";

const base = ["20250714231842", "20260705225135", "20260912113814"];

describe("compareMigrationSets", () => {
  it("passes when the sets are identical", () => {
    const result = compareMigrationSets(base, base);
    expect(result.ok).toBe(true);
    expect(result.missingLocal).toEqual([]);
    expect(result.missingRemote).toEqual([]);
    expect(result.skewTolerated).toBeNull();
  });

  it("fails on a fixture orphan applied remotely with no committed file", () => {
    const result = compareMigrationSets([...base, "20260913090000"], base);
    expect(result.ok).toBe(false);
    expect(result.missingLocal).toEqual(["20260913090000"]);
    expect(formatParityReport(result)).toContain("no committed migration file");
  });

  it("fails on a committed file that was never applied", () => {
    const result = compareMigrationSets(base, [...base, "20260913090000"]);
    expect(result.ok).toBe(false);
    expect(result.missingRemote).toEqual(["20260913090000"]);
  });

  it("tolerates the documented trailing +1s CLI skew, and says so", () => {
    const repo = ["20250714231842", "20260912113814"];
    const remote = ["20250714231842", "20260912113815"];
    const result = compareMigrationSets(remote, repo);
    expect(result.ok).toBe(true);
    expect(result.skewTolerated).toEqual({
      repo: "20260912113814",
      remote: "20260912113815",
    });
    expect(formatParityReport(result)).toContain("+1s CLI skew");
  });

  it("does not tolerate skew on a non-trailing version", () => {
    const repo = ["20250714231842", "20260912113814"];
    const remote = ["20250714231843", "20260912113814"];
    expect(compareMigrationSets(remote, repo).ok).toBe(false);
  });

  it("does not tolerate a skew larger than one second", () => {
    const repo = ["20260912113814"];
    const remote = ["20260912113820"];
    expect(compareMigrationSets(remote, repo).ok).toBe(false);
  });

  it("rejects malformed versions", () => {
    const result = compareMigrationSets(["not-a-version"], ["not-a-version"]);
    expect(result.ok).toBe(false);
    expect(result.malformed).toContain("not-a-version");
  });

  it("de-duplicates repeated versions before comparing", () => {
    expect(compareMigrationSets([...base, ...base], base).ok).toBe(true);
  });
});

describe("migrations waiting for a merge", () => {
  const added = [...base, "20260913090000"];

  it("lists a pull request's own new migration without failing", () => {
    const result = compareMigrationSets(base, added, { pendingNewer: true });
    expect(result.ok).toBe(true);
    expect(result.pending).toEqual(["20260913090000"]);
    expect(formatParityReport(result)).toContain("applied when it merges");
  });

  it("still fails when the unapplied file is older than production's newest", () => {
    const result = compareMigrationSets(base, [...base, "20260801000000"], {
      pendingNewer: true,
    });
    expect(result.ok).toBe(false);
    expect(result.missingRemote).toEqual(["20260801000000"]);
  });

  it("still fails when production holds a version with no file", () => {
    const result = compareMigrationSets([...base, "20260912120000"], added, {
      pendingNewer: true,
    });
    expect(result.ok).toBe(false);
    expect(result.missingLocal).toEqual(["20260912120000"]);
  });
});

describe("migrations production overtook", () => {
  const remote = [...base, "20261231235958"];
  const files = [
    ...base.map((version) => `${version}_old.sql`),
    "20270102000000_third.sql",
    "20261231110000_first.sql",
    "20261231110001_second.sql",
    "20261231235958_owner.sql",
  ];

  it("get new numbers after production's newest, in the order they had", () => {
    const plan = renamePlan(remote, files);
    // The third sorts after it already, and would sort before the second.
    expect(plan).toEqual([
      { from: "20261231110000_first.sql", to: "20261231235959_first.sql" },
      { from: "20261231110001_second.sql", to: "20270101000000_second.sql" },
      { from: "20270102000000_third.sql", to: "20270101000001_third.sql" },
    ]);
    const after = files.map(
      (file) => plan.find(({ from }) => from === file)?.to ?? file,
    );
    expect(
      compareMigrationSets(
        remote,
        after.map((file) => file.slice(0, 14)),
        { pendingNewer: true },
      ).ok,
    ).toBe(true);
    expect(renamePlan(remote, after)).toEqual([]);
  });

  it("are named with their commands by the check itself", () => {
    const dir = mkdtempSync(join(tmpdir(), "parity-"));
    try {
      mkdirSync(join(dir, "supabase/migrations"), { recursive: true });
      for (const file of files)
        writeFileSync(join(dir, "supabase/migrations", file), "");
      // Stands in for the database client.
      const psql = `#!/bin/sh\nprintf '%s\\n' ${remote.join(" ")}\n`;
      writeFileSync(join(dir, "psql"), psql, { mode: 0o755 });
      const run = (event: string) =>
        spawnSync(
          "node",
          [join(process.cwd(), "scripts/check-remote-migration-parity.mjs")],
          {
            cwd: dir,
            encoding: "utf8",
            env: {
              ...process.env,
              PATH: `${dir}:${process.env["PATH"]}`,
              SUPABASE_DB_URL: "stand-in",
              GITHUB_EVENT_NAME: event,
            },
          },
        );
      const refused = run("pull_request");
      expect(refused.status).toBe(1);
      expect(refused.stderr).toContain(
        "git mv supabase/migrations/20261231110000_first.sql supabase/migrations/20261231235959_first.sql",
      );
      // Elsewhere an unapplied file is drift, and a new number hides it.
      const scheduled = run("schedule");
      expect(scheduled.status).toBe(1);
      expect(scheduled.stderr).not.toContain("git mv");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("policy exclusions", () => {
  const excludedVersions = ["20260806004010"];

  it("tolerates an excluded applied version with no committed file, and reports it", () => {
    const result = compareMigrationSets([...base, "20260806004010"], base, {
      excludedVersions,
    });
    expect(result.ok).toBe(true);
    expect(result.missingLocal).toEqual([]);
    expect(result.excludedApplied).toEqual(["20260806004010"]);
    expect(formatParityReport(result)).toContain("excluded by policy");
  });

  it("still fails on a NON-excluded orphan alongside an excluded one", () => {
    const result = compareMigrationSets(
      [...base, "20260806004010", "20260913090000"],
      base,
      { excludedVersions },
    );
    expect(result.ok).toBe(false);
    expect(result.missingLocal).toEqual(["20260913090000"]);
  });

  it("fails when an excluded version also has a committed file", () => {
    const repo = [...base, "20260806004010"];
    const result = compareMigrationSets([...base, "20260806004010"], repo, {
      excludedVersions,
    });
    expect(result.ok).toBe(false);
    expect(result.excludedButCommitted).toEqual(["20260806004010"]);
  });
});

describe("parseExclusionRegistry", () => {
  it("ignores comments and blank lines, and keeps only the version column", () => {
    const contents = [
      "# a comment",
      "",
      "20260806004010 c302f0d8b3280b06bfd7215a8b74a2ac",
      "  20260806004150   f26f8a822c5cffaf2a2cbfc905401dea  ",
    ].join("\n");
    expect(parseExclusionRegistry(contents)).toEqual([
      "20260806004010",
      "20260806004150",
    ]);
  });
});

describe("SQL in supabase/", () => {
  // Three unapplied drafts sat in supabase/manual-migrations until 30/12/2026.
  // One would have posted the service role key to a preview address.
  it("is all in migrations/, where it is reviewed, recorded and run", () => {
    const strays = readdirSync("supabase", { recursive: true })
      .map(String)
      .filter((path) => path.endsWith(".sql"))
      // rollbacks/ holds the written undo of an applied migration, run by hand.
      .filter((path) => !/^(?:migrations|rollbacks)\//.test(path));
    expect(strays).toEqual([]);
  });
});
