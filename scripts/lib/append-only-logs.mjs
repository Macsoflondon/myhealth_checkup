/**
 * The change log and the function log are append-only for a signed-in session
 * (migration 20261231110000). A later migration that grants a session more,
 * or adds a policy that covers editing or deleting, would undo that without
 * any test noticing: the scenario suite replays the append-only migration
 * alone. This rule reads every later migration for such a statement.
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { sqlStatements } from "./sql-statements.mjs";

/** The migration that made the logs append-only, by name: its number can change. */
export const APPEND_ONLY_MIGRATION = "security_logs_append_only";

/** That migration's version. Later files are checked. */
export const APPEND_ONLY_SINCE = readdirSync(
  join(import.meta.dirname, "../../supabase/migrations"),
)
  .find((file) => file.slice(15) === `${APPEND_ONLY_MIGRATION}.sql`)
  ?.slice(0, 14);
if (!APPEND_ONLY_SINCE)
  throw new Error(`No migration is named ${APPEND_ONLY_MIGRATION}.`);

/** What a signed-in session may still be granted on each log. */
export const APPEND_ONLY_LOGS = {
  admin_activity_log: ["select", "insert"],
  edge_function_logs: ["select"],
};

const SESSION_ROLES = /\b(anon|authenticated|public)\b/i;

/**
 * Every statement of a file, with those inside a function or DO body and those
 * in a string that EXECUTE runs. A log's name may be a quoted identifier.
 * @returns {string[]}
 */
const everyStatement = (sql) =>
  sqlStatements(sql).flatMap(({ text, strings, bodies }) => [
    text,
    ...bodies.flatMap(everyStatement),
    ...(/\bexecute\b/i.test(text) ? strings.flatMap(everyStatement) : []),
  ]);

/** "public"."admin_activity_log" and admin_activity_log are one table. */
const tableName = (written) =>
  written
    .replaceAll('"', "")
    .replace(/^public\s*\.\s*/i, "")
    .toLowerCase();

/** "update (a, b), delete" becomes ["update", "delete"]. */
const privilegeNames = (list) =>
  list
    .replace(/\([^)]*\)/g, "")
    .split(",")
    .map((name) => name.trim().toLowerCase().replace(/\s+/g, " "))
    .filter(Boolean);

/**
 * The statements in one migration that would let a session write a log again.
 * @param {string} file
 * @param {string} sql
 * @returns {string[]}
 */
export function appendOnlyViolations(file, sql) {
  if (file.slice(0, 14) <= APPEND_ONLY_SINCE) return [];
  const found = [];
  for (const statement of everyStatement(sql)) {
    // Not anchored: a statement inside a DO block follows "begin" or "then".
    const grant = /(?:^| )grant (.+?) on (.+?) to (.+)$/i.exec(statement);
    if (grant) {
      const [, privileges, objects, roles] = grant;
      if (!SESSION_ROLES.test(roles)) continue;
      const names = privilegeNames(privileges);
      const everyTable = /\ball tables in schema public\b/i.test(objects);
      for (const [log, allowed] of Object.entries(APPEND_ONLY_LOGS)) {
        const named = new RegExp(`\\b(public\\.)?"?${log}"?\\b`, "i").test(
          objects,
        );
        if (!named && !everyTable) continue;
        const extra = names.filter((name) => !allowed.includes(name));
        if (extra.length)
          found.push(
            `${file}: grants ${extra.join(", ")} on ${log} to a signed-in session`,
          );
      }
      continue;
    }
    const unlocked =
      /(?:^| )alter table (?:if exists )?(?:only )?(\S+) disable row level security/i.exec(
        statement,
      );
    if (unlocked && APPEND_ONLY_LOGS[tableName(unlocked[1])]) {
      found.push(
        `${file}: turns row level security off on ${tableName(unlocked[1])}`,
      );
      continue;
    }
    // The policy's own name may hold the word "on".
    const policy =
      /(?:^| )create policy (?:"(?:[^"]|"")*"|\S+) on (\S+)(.*)$/i.exec(
        statement,
      );
    if (!policy) continue;
    const table = tableName(policy[1]);
    const allowed = APPEND_ONLY_LOGS[table];
    if (!allowed) continue;
    const rest = policy[2];
    if (/\bas restrictive\b/i.test(rest)) continue;
    if (/\bto service_role\b/i.test(rest) && !SESSION_ROLES.test(rest))
      continue;
    const command = (
      /\bfor (all|select|insert|update|delete)\b/i.exec(rest)?.[1] ?? "all"
    ).toLowerCase();
    if (!allowed.includes(command))
      found.push(
        `${file}: adds a policy for ${command} on ${table}, which is append-only`,
      );
  }
  return found;
}
