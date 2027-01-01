import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import baseline from "../../../../scripts/security-scan-baseline.json";
import {
  judgeScan,
  publicLines,
} from "../../../../scripts/check-security-scan.mjs";

const accepted = { "rls_no_policy:public.known": "Server only." };
const finding = (key: string, level = "warn") => ({ key, level, title: key });
const judge = (findings: unknown[], scan: Record<string, unknown> = {}) =>
  judgeScan(
    {
      snapshot_id: "s1",
      total_findings: findings.length,
      error_count: 0,
      // The scan 15 minutes ago already held it.
      diff: { added_count: 0 },
      ...scan,
    },
    [{ id: "s1", findings }],
    accepted,
  );

describe("the security scan gate", () => {
  it("passes a scan whose findings are all accepted", () => {
    expect(judge([finding("rls_no_policy:public.known")])).toEqual({
      problems: [],
      gone: [],
      named: 0,
    });
  });

  it("fails on a warning nobody accepted, however long the scan has held it", () => {
    const { problems } = judge([
      finding("rls_no_policy:public.known"),
      finding("definer_search_path:loose"),
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("definer_search_path:loose");
  });

  it("fails on an error even when its key is accepted", () => {
    expect(
      judge([finding("rls_no_policy:public.known", "error")], {
        error_count: 1,
      }).problems,
    ).toHaveLength(1);
  });

  it("fails when the scan cannot be read in full", () => {
    const scan = { snapshot_id: "s1", total_findings: 0, error_count: 0 };
    for (const [answer, rows] of [
      [{ error: "Internal server error" }, []],
      [scan, []],
      [scan, { message: "permission denied" }],
      [scan, [{ id: "another", findings: [] }]],
      [{ ...scan, total_findings: 2 }, [{ id: "s1", findings: [] }]],
      [null, null],
    ])
      expect(judgeScan(answer, rows, accepted).problems).toHaveLength(1);
  });

  it("names an accepted finding that is gone, without failing", () => {
    expect(judge([])).toEqual({
      problems: [],
      gone: ["rls_no_policy:public.known"],
      named: 0,
    });
  });

  // The repository is public, so its job logs and artifacts are too. Until
  // 01/01/2027 the job printed each open finding and uploaded the stored scan.
  it("prints how many findings are open, never which", () => {
    const verdict = judge(
      [
        finding("rls_no_policy:public.known"),
        finding("definer_search_path:loose"),
        finding("rls_disabled:public.members", "error"),
      ],
      { error_count: 1 },
    );
    expect(verdict.named).toBe(2);
    const printed = publicLines(verdict).join("\n");
    expect(printed).toContain("2 findings nobody has accepted (1 at error");
    expect(printed).toContain("Crux Control under Security diff");
    for (const secret of ["loose", "members", "rls_disabled", "definer_"])
      expect(printed).not.toContain(secret);
    // One finding reads as one.
    expect(
      publicLines(judge([finding("definer_search_path:loose")])).join("\n"),
    ).toContain("1 finding nobody has accepted (0 at error");
  });

  it("still prints a fault of the scan itself, and an accepted key that is gone", () => {
    expect(publicLines(judgeScan(null, null, accepted))).toEqual([
      "::error::The scan could not be read in full.",
    ]);
    // The count says one error and the stored scan names none.
    expect(publicLines(judge([], { error_count: 1 }))).toEqual([
      expect.stringContaining("rls_no_policy:public.known is accepted"),
      "::error::The scan counted 1 errors.",
    ]);
  });

  it("does not quote a stored scan that cannot be parsed", () => {
    const dir = mkdtempSync(join(tmpdir(), "scan-gate-"));
    try {
      const [scan, stored] = [join(dir, "scan"), join(dir, "stored")];
      writeFileSync(scan, '{"snapshot_id":"s1","total_findings":1}');
      for (const half of ["rls_disabled:public.members", '[{"id":"s1","fin']) {
        writeFileSync(stored, half);
        const run = spawnSync(
          "node",
          ["scripts/check-security-scan.mjs", scan, stored],
          { encoding: "utf8" },
        );
        expect(run.status).toBe(1);
        expect(run.stdout).toContain("The scan could not be read in full.");
        expect(`${run.stdout}${run.stderr}`).not.toMatch(/rls_|SyntaxError/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("accepts warnings only, each with a reason", () => {
    for (const [key, reason] of Object.entries(baseline.accepted)) {
      expect(key).toMatch(/^(rls_no_policy|definer_search_path):/);
      expect(reason.length).toBeGreaterThan(10);
    }
  });

  it("is what the workflow runs", () => {
    const workflow = readFileSync(
      ".github/workflows/security-scan.yml",
      "utf8",
    );
    expect(workflow).toContain("node scripts/check-security-scan.mjs");
    expect(workflow).not.toContain("added_count");
  });

  it("keeps the stored scan out of the workspace, the log and the artifact", () => {
    const workflow = readFileSync(
      ".github/workflows/security-scan.yml",
      "utf8",
    ).replace(/^\s*#.*$/gm, "");
    // Read into the runner's own folder, which no step uploads.
    expect(workflow).toMatch(/-o "\$RUNNER_TEMP\/stored-scan\.json"/);
    expect(workflow).toContain(
      'check-security-scan.mjs scan.json "$RUNNER_TEMP/stored-scan.json"',
    );
    expect(workflow).not.toMatch(/findings\.json/);
    expect(workflow).not.toMatch(
      /\b(?:cat|tee|echo)\b[^\n]*(?:stored-scan|answer\.json)/,
    );
    // The function's answer is cut down to its figures before it is shown.
    expect(workflow).toContain(
      "jq '{snapshot_id, scanned_at, total_findings, error_count, warn_count}'",
    );
    const uploads = workflow.split("actions/upload-artifact").slice(1);
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toMatch(/\bpath: scan\.json\n/);
    expect(uploads[0]).not.toMatch(/RUNNER_TEMP|stored-scan/);
  });
});
