import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  compareMigrationSets,
  formatParityReport,
  parseExclusionRegistry,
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
