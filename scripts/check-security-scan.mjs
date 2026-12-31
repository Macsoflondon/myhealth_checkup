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
 * Usage: node scripts/check-security-scan.mjs <scan.json> <findings.json>
 *   scan.json      the function's answer
 *   findings.json  the stored scan: [{ "id": ..., "findings": [...] }]
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** What is wrong with a scan, and which accepted findings are gone. */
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
    return { problems: ["The scan could not be read in full."], gone: [] };

  const problems = findings
    .filter(
      ({ key, level }) => level !== "warn" || !Object.hasOwn(accepted, key),
    )
    .map(({ key, level, title }) => `${level}: ${title} (${key})`);
  if (scan.error_count > 0 && problems.length === 0)
    problems.push(`The scan counted ${scan.error_count} errors.`);
  const keys = new Set(findings.map(({ key }) => key));
  return {
    problems,
    gone: Object.keys(accepted).filter((key) => !keys.has(key)),
  };
}

function main() {
  const read = (path) => JSON.parse(readFileSync(path, "utf8"));
  const [scanPath, findingsPath] = process.argv.slice(2);
  const { accepted } = read(
    new URL("./security-scan-baseline.json", import.meta.url),
  );
  const { problems, gone } = judgeScan(
    read(scanPath),
    read(findingsPath),
    accepted,
  );
  for (const key of gone)
    console.log(
      `::warning::${key} is accepted in scripts/security-scan-baseline.json but the scan no longer finds it.`,
    );
  for (const problem of problems) console.error(`::error::${problem}`);
  if (problems.length > 0) process.exit(1);
  console.log("ok: every finding of the scan is accepted.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
