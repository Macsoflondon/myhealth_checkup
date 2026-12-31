/**
 * The change log and the function log are append-only for a signed-in session
 * (migration 20261231110000). A later migration that grants a session more,
 * or adds a policy that covers editing or deleting, would undo that without
 * any test noticing: the scenario suite replays the append-only migration
 * alone. This rule reads every later migration for such a statement.
 */

/** The migration that made the logs append-only. Later files are checked. */
export const APPEND_ONLY_SINCE = "20261231110000";

/** What a signed-in session may still be granted on each log. */
export const APPEND_ONLY_LOGS = {
  admin_activity_log: ["select", "insert"],
  edge_function_logs: ["select"],
};

const SESSION_ROLES = /\b(anon|authenticated|public)\b/i;

const stripComments = (sql) =>
  sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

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
  for (const raw of stripComments(sql).split(";")) {
    const statement = raw.replace(/\s+/g, " ").trim();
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
    const policy =
      /(?:^| )create policy .+? on (?:public\.)?"?([a-z_][a-z0-9_]*)"?(.*)$/i.exec(
        statement,
      );
    if (!policy) continue;
    const allowed = APPEND_ONLY_LOGS[policy[1].toLowerCase()];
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
        `${file}: adds a policy for ${command} on ${policy[1]}, which is append-only`,
      );
  }
  return found;
}
