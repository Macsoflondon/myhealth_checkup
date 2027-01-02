#!/usr/bin/env node
/**
 * Fails when the security scan holds a finding nobody has accepted.
 *
 * The scan function compares each scan with the one before it, and a scheduled
 * job stores one every 15 minutes. So "new since the last scan" is empty for
 * anything older than that. This compares with a fixed list instead:
 * scripts/security-scan-baseline.json. To accept a warning, add its key there
 * with the reason. An error can never be accepted.
 *
 * The repository is public, and so is this job's log. A finding nobody has
 * accepted is a weakness that is open right now, so the log gives the number
 * and not the names. An admin reads them in Crux Control under Security diff.
 *
 * Usage: node scripts/check-security-scan.mjs <scan.json> <findings.json>
 *   scan.json      the function's answer
 *   findings.json  the stored scan: [{ "id": ..., "findings": [...] }]
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/**
 * What is wrong with a scan, and which accepted findings are gone. The first
 * `named` problems each name a finding: they are for tests and never printed.
 */
export function judgeScan(scan, rows, accepted) {
  const stored = Array.isArray(rows) ? rows[0] : null;
  const findings = stored?.findings;
  if (
    typeof scan?.error_count !== "number" ||
    !scan.snapshot_id ||
    stored?.id !== scan.snapshot_id ||
    !Array.isArray(findings) ||
    findings.length !== scan.total_findings ||
    findings.some((finding) => typeof finding?.key !== "string")
  )
    return {
      problems: ["The scan could not be read in full."],
      gone: [],
      named: 0,
    };

  const open = findings.filter(
    ({ key, level }) => level !== "warn" || !Object.hasOwn(accepted, key),
  );
  const problems = open.map(
    ({ key, level, title }) => `${level}: ${title} (${key})`,
  );
  if (scan.error_count > 0 && problems.length === 0)
    problems.push(`The scan counted ${scan.error_count} errors.`);
  const keys = new Set(findings.map(({ key }) => key));
  return {
    problems,
    gone: Object.keys(accepted).filter((key) => !keys.has(key)),
    named: open.length,
  };
}

/** The lines the job prints: a count of open findings, never their names. */
export function publicLines({ problems, gone, named }) {
  const lines = gone.map(
    (key) =>
      `::warning::${key} is accepted in scripts/security-scan-baseline.json but the scan no longer finds it.`,
  );
  if (named > 0) {
    const errors = problems
      .slice(0, named)
      .filter((problem) => problem.startsWith("error: ")).length;
    lines.push(
      `::error::The scan holds ${named} ${named === 1 ? "finding" : "findings"} nobody has accepted (${errors} at error level). This log is public, so it does not name them. Read them in Crux Control under Security diff.`,
    );
  }
  for (const problem of problems.slice(named))
    lines.push(`::error::${problem}`);
  return lines;
}

function main() {
  // Node quotes the start of a text it cannot parse. Here that text can name
  // a finding, so half a file counts as one that could not be read.
  const read = (path) => {
    try {
      return JSON.parse(readFileSync(path, "utf8"));
    } catch {
      return null;
    }
  };
  const [scanPath, findingsPath] = process.argv.slice(2);
  const { accepted } = JSON.parse(
    readFileSync(
      new URL("./security-scan-baseline.json", import.meta.url),
      "utf8",
    ),
  );
  const verdict = judgeScan(read(scanPath), read(findingsPath), accepted);
  for (const line of publicLines(verdict)) console.log(line);
  if (verdict.problems.length > 0) process.exit(1);
  console.log("ok: every finding of the scan is accepted.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
