import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import baseline from "../../../../scripts/security-scan-baseline.json";
import { judgeScan } from "../../../../scripts/check-security-scan.mjs";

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
    });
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
});
