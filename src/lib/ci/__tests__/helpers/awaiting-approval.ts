import { existsSync } from "node:fs";

/**
 * Database changes written for the owner's approval and not applied yet. Each
 * sits under docs/, outside supabase/migrations, and code already names what
 * it adds. The generated types hold none of it until the owner applies the
 * change, so the guards that read those types let these names through, and
 * only these.
 *
 * An entry lasts as long as its draft. Once the change is applied and the
 * types are generated again, awaiting-approval.test.ts fails until the entry
 * is gone, and with it the cast that stood in for the missing types.
 */
export interface Draft {
  file: string;
  /** Functions the draft creates. */
  functions: readonly string[];
  /** Columns the draft adds, as table.column. */
  columns: readonly string[];
  /** Files under src/ that cast the database client until the types hold the names. */
  casts: readonly string[];
}

// None waits today. The review scores draft of 02/01/2027 was applied the same
// day as migration 20270102165200, and its names are in the generated types.
export const AWAITING_APPROVAL: readonly Draft[] = [];

const waiting = AWAITING_APPROVAL.filter(({ file }) => existsSync(file));
export const awaitedFunctions: ReadonlySet<string> = new Set(
  waiting.flatMap(({ functions }) => functions),
);
export const awaitedColumns: ReadonlySet<string> = new Set(
  waiting.flatMap(({ columns }) => columns),
);
export const awaitedCasts: ReadonlySet<string> = new Set(
  waiting.flatMap(({ casts }) => casts),
);
