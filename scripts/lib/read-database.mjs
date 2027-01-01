/**
 * Runs one SELECT with psql for the checks that read the live database. Their
 * log is public. psql's own error can quote a piece of a badly written
 * address, the password included, and GitHub masks only the whole address. So
 * the error says what kind of failure it was, and never repeats psql.
 */
import { spawnSync } from "node:child_process";

const CAUSES = [
  [
    /authentication failed|no password supplied|tenant or user not found/i,
    "the sign-in was refused",
  ],
  [
    /invalid percent-encoded|connection option|invalid URI|could not parse|could not translate host|missing "="/i,
    "SUPABASE_DB_URL cannot be read as an address. A special character in the password must be percent-encoded",
  ],
  [
    /connection to server|timeout expired|connection refused|closed the connection/i,
    "the server did not answer",
  ],
  [/permission denied/i, "this account may not read what the check needs"],
  [/does not exist/i, "something the check reads is not there"],
];

/**
 * @param {string} dbUrl
 * @param {string} query
 * @returns {string} what psql printed, tab between columns
 */
export function readDatabase(dbUrl, query) {
  const run = spawnSync(
    "psql",
    [
      ...["-X", "-At", "-F", "\t", "-v", "ON_ERROR_STOP=1"],
      ...["-d", dbUrl, "-c", query],
    ],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  );
  if (run.status === 0) return run.stdout;
  const cause =
    run.error?.code === "ENOENT"
      ? "psql is not installed"
      : (CAUSES.find(([said]) => said.test(run.stderr ?? ""))?.[1] ??
        `psql ended with ${run.status ?? run.signal ?? "no result"}`);
  console.error(
    `::error::The database could not be read: ${cause}. This log is public, so it does not repeat psql's own message. Run the check yourself to see more.`,
  );
  process.exit(1);
}
