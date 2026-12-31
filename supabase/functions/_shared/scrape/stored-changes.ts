// What a sync has to write for a test it read again. Most runs find a test
// exactly as it is stored: that test gets one shared "checked" stamp and
// nothing else, so a run writes the tests that changed and reports only those
// as updated. Until 31/12/2026 every run wrote every row.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { DESCRIPTION_REMOVED } from "./description.ts";
import type { Removals } from "./removals.ts";
import type { ReviewItems } from "./review-items.ts";
import type { RunOutcome } from "./run-outcome.ts";

type Columns = Record<string, unknown>;

/**
 * What a run says about a write the database refused. Its own words can name
 * tables and values, so they go to the function log only.
 */
export function refusedWrite(
  test: string | null,
  error: { message: string },
): string {
  console.error(`[sync] not written: ${test ?? "a test"}: ${error.message}`);
  return "not written: the database refused it";
}

/** Dates a sync sets on every read. They never make a test "changed". */
const STAMPS: ReadonlySet<string> = new Set([
  "last_validated_at",
  "scraped_at",
  "updated_at",
  "url_verified_at",
  "description_generated_at",
]);

const isNumber = (value: unknown): boolean =>
  typeof value === "number" ||
  (typeof value === "string" && value.trim() !== "" && Number.isFinite(+value));

function same(stored: unknown, next: unknown): boolean {
  if (stored == null || next == null) return stored == null && next == null;
  // numeric columns can arrive as text ("49.00").
  if (typeof next === "number" || typeof stored === "number")
    return (
      isNumber(stored) &&
      isNumber(next) &&
      Math.abs(Number(stored) - Number(next)) < 0.005
    );
  return typeof next === "object" || typeof stored === "object"
    ? JSON.stringify(stored) === JSON.stringify(next)
    : stored === next;
}

/**
 * The columns that differ from the stored row, or null when none does. A
 * column that was not read back counts as different, so it is written.
 */
export function changedColumns(stored: Columns, next: Columns): Columns | null {
  const changes: Columns = {};
  for (const [column, value] of Object.entries(next))
    if (
      !STAMPS.has(column) &&
      !(column in stored && same(stored[column], value))
    )
      changes[column] = value;
  if (Object.keys(changes).length === 0) return null;
  // The dates belong to what was read, so they go with the change.
  for (const [column, value] of Object.entries(next))
    if (
      STAMPS.has(column) &&
      (column !== "description_generated_at" || "description" in changes)
    )
      changes[column] = value;
  return changes;
}

const IDS_PER_REQUEST = 100;

/**
 * Marks tests that were read and had not changed as checked, in one statement
 * for each hundred. Returns why some were not marked, or null.
 */
export async function stampChecked(
  db: SupabaseClient,
  providerId: string,
  ids: readonly string[],
  stamps: Columns,
): Promise<string | null> {
  let failed = 0;
  for (let at = 0; at < ids.length; at += IDS_PER_REQUEST) {
    const part = ids.slice(at, at + IDS_PER_REQUEST);
    const { error } = await db
      .from("provider_tests")
      .update(stamps)
      .eq("provider_id", providerId)
      .in("id", part);
    if (error) failed += part.length;
  }
  return failed > 0
    ? `${failed} unchanged tests could not be marked as checked`
    : null;
}

/**
 * Writes the removals that stand and answers the ids it wrote. Says in the
 * run's review items which descriptions went.
 */
export async function writeRemovals<
  Row extends { id: string; test_name: string; url: string | null },
>(
  removals: Removals<Row>,
  run: {
    db: SupabaseClient;
    outcome: RunOutcome;
    review: ReviewItems;
    dry: boolean;
  },
): Promise<string[]> {
  const written: string[] = [];
  for (const { row, columns, facts } of removals.settle(run.outcome)) {
    const about = row.url ? { url: row.url } : {};
    if (!run.dry) {
      const { error } = await run.db
        .from("provider_tests")
        .update(columns)
        .eq("id", row.id);
      if (error) {
        run.outcome.problem({
          test: row.test_name,
          ...about,
          message: refusedWrite(row.test_name, error),
        });
        continue;
      }
      written.push(row.id);
    }
    if (facts.includes("description"))
      run.review.add({
        kind: "listing",
        message: DESCRIPTION_REMOVED,
        ...about,
        test_id: row.id,
        test_name: row.test_name,
      });
  }
  return written;
}
