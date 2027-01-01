/**
 * Reads src/integrations/supabase/types.ts, the generated description of the
 * database, and compares it with the database itself. Used by the guard
 * query-columns-exist.test.ts and by scripts/check-types-match-live.mjs.
 */

const ONLY_LIVE = ": in the database, not in the types";

/** The body of one section ("Tables", "Views", "Functions") of schema public. */
function section(types, name) {
  const start = types.indexOf(`\n    ${name}: {\n`);
  if (start < 0) return "";
  const end = types.indexOf("\n    }", start + 1);
  return types.slice(start, end);
}

/** Table or view name to the columns of its Row type. */
export function columnsInTypes(types) {
  const relations = new Map();
  for (const name of ["Tables", "Views"]) {
    const block = /\n {6}([a-z_0-9]+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\}/g;
    for (const [, relation, row] of section(types, name).matchAll(block))
      relations.set(
        relation,
        new Set(
          [...row.matchAll(/^ {10}([A-Za-z_0-9]+)\??:/gm)].map((m) => m[1]),
        ),
      );
  }
  return relations;
}

/** Function name to every argument name one of its versions takes. */
export function argumentsInTypes(types) {
  const functions = new Map();
  const body = section(types, "Functions");
  const entries = body.split(/\n {6}(?=[a-z_0-9]+:)/).slice(1);
  for (const entry of entries) {
    const name = entry.slice(0, entry.indexOf(":"));
    const names = new Set();
    for (const [, args] of entry.matchAll(/Args:\s*\{([\s\S]*?)\}/g))
      for (const [, arg] of args.matchAll(/([A-Za-z_0-9]+)\??:/g))
        names.add(arg);
    functions.set(name, names);
  }
  return functions;
}

/**
 * What differs, one plain line each. Empty when the two agree. The database
 * makes a new partition each year by itself, so one the types do not name yet
 * is no difference. One they do name is compared like any table.
 */
export function compareColumns(inTypes, live, partitions = new Set()) {
  const lines = [];
  for (const [relation, columns] of inTypes) {
    const actual = live.get(relation);
    if (!actual) {
      lines.push(`${relation}: in the types, not in the database`);
      continue;
    }
    for (const column of columns)
      if (!actual.has(column))
        lines.push(`${relation}.${column}: in the types, not in the database`);
    for (const column of actual)
      if (!columns.has(column)) lines.push(`${relation}.${column}${ONLY_LIVE}`);
  }
  for (const relation of live.keys())
    if (!inTypes.has(relation) && !partitions.has(relation))
      lines.push(`${relation}${ONLY_LIVE}`);
  return lines.sort();
}

/**
 * The differences as the public job log may show them. A name in the types is
 * in this repository already. One only the live database holds is not, so
 * those are counted.
 */
export function publicDifferences(lines) {
  const unknown = lines.filter((line) => line.endsWith(ONLY_LIVE));
  const known = lines.filter((line) => !line.endsWith(ONLY_LIVE));
  return unknown.length === 0
    ? known
    : [
        ...known,
        `${unknown.length} more in the database, not in the types. This log is public, so it does not name them: run the check yourself with SUPABASE_DB_URL set.`,
      ];
}

/**
 * Rows of "relation<TAB>column<TAB>is a partition (t or f)", as psql -At -F
 * prints them.
 */
export function parseLiveColumns(output) {
  const live = new Map();
  const partitions = new Set();
  for (const line of output.split("\n")) {
    const [relation, column, partition] = line.trim().split("\t");
    if (!relation || !column) continue;
    live.set(relation, (live.get(relation) ?? new Set()).add(column));
    if (partition === "t") partitions.add(relation);
  }
  return { live, partitions };
}
