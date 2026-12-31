// Facts a run would remove because the provider's page no longer states them.
//
// One page that stops stating a result time has changed. Most pages of a run
// that stop at once have a new layout we cannot read, and emptying every test
// on their word would be a fault of ours. So a removal waits until the run has
// read its pages. When more than three, and more than half, of the tests that
// hold a fact would lose it, none does and the run says so. Until 31/12/2026
// only the store feeds had such a rule (store-sync.ts).
//
// Imports types only from npm, so Vitest can load it too.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { DESCRIPTION_REMOVED } from "./description.ts";
import type { ReviewItems } from "./review-items.ts";
import type { RunOutcome } from "./run-outcome.ts";
import { refusedWrite } from "./stored-changes.ts";

type Columns = Record<string, unknown>;

export type Fact =
  | "result time"
  | "description"
  | "clinician review"
  | "biomarkers"
  | "blood draw fee";

/** This many tests losing a fact in one run is ordinary. */
const FEW_TESTS = 3;

/** Above this share of the tests that hold a fact, our reading is in doubt. */
const MOST = 0.5;
/**
 * The blood draw fee is one notice the whole site prints, and some pages have
 * none (5 of 16 saved ones). A new layout would lose nearly all of them.
 */
const LIMIT: Partial<Record<Fact, number>> = { "blood draw fee": 0.9 };

/** The column that says a test holds the fact, and the ones that go with it. */
const FACTS: Record<Fact, { held: string; columns: readonly string[] }> = {
  "result time": {
    held: "turnaround_days_text",
    columns: [
      "turnaround_days_text",
      "turnaround_raw",
      "turnaround_days",
      "turnaround_hours",
      "turnaround_unit",
      "turnaround_not_stated",
    ],
  },
  description: {
    held: "description",
    columns: [
      "description",
      "description_scraped",
      "description_source",
      "description_generated_at",
    ],
  },
  "clinician review": {
    held: "gp_review_included",
    columns: ["gp_review_included"],
  },
  biomarkers: {
    held: "biomarkers_list",
    columns: [
      "biomarkers_list",
      "biomarker_count",
      "biomarker_count_qualifier",
      "biomarkers_not_stated",
    ],
  },
  "blood draw fee": {
    held: "clinic_phlebotomy_cost",
    columns: ["clinic_phlebotomy_cost"],
  },
};

const isEmpty = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

export interface Removal<Row> {
  row: Row;
  columns: Columns;
  facts: Fact[];
}

export class Removals<Row extends object> {
  private readonly held = new Map<Fact, number>();
  private readonly lost = new Map<Fact, number>();
  private waiting: Array<{ row: Row; fact: Fact; columns: Columns }> = [];

  /**
   * Takes the removals out of what a run would write for one test, and returns
   * the rest, or null when nothing else changed. `uncounted` names the facts
   * this page is not expected to state, so it says nothing about the others.
   */
  take(
    row: Row,
    changes: Columns | null,
    uncounted: readonly Fact[] = [],
  ): Columns | null {
    const stored = row as Columns;
    const rest: Columns = { ...changes };
    for (const fact of Object.keys(FACTS) as Fact[]) {
      const { held, columns } = FACTS[fact];
      if (isEmpty(stored[held])) continue;
      const counts = !uncounted.includes(fact);
      if (counts) this.held.set(fact, (this.held.get(fact) ?? 0) + 1);
      if (!changes || !(held in changes) || !isEmpty(changes[held])) continue;
      if (counts) this.lost.set(fact, (this.lost.get(fact) ?? 0) + 1);
      const removed: Columns = {};
      for (const column of columns)
        if (column in rest) {
          removed[column] = rest[column];
          delete rest[column];
        }
      this.waiting.push({ row, fact, columns: removed });
    }
    // The check dates alone are no change.
    return Object.keys(rest).some((column) => !/_at$/.test(column))
      ? rest
      : null;
  }

  /** What may be removed after all, by test. Names each fact in doubt. */
  settle(outcome: Pick<RunOutcome, "problem">): Removal<Row>[] {
    const doubted = new Set<Fact>();
    for (const [fact, lost] of this.lost) {
      const held = this.held.get(fact) ?? 0;
      if (lost <= FEW_TESTS || lost <= held * (LIMIT[fact] ?? MOST)) continue;
      doubted.add(fact);
      outcome.problem({
        message: `${lost} of ${held} pages no longer state the ${fact}: their format may have changed, so none was removed`,
      });
    }
    const byRow = new Map<Row, Removal<Row>>();
    for (const { row, fact, columns } of this.waiting) {
      if (doubted.has(fact)) continue;
      const removal = byRow.get(row) ?? { row, columns: {}, facts: [] };
      Object.assign(removal.columns, columns);
      removal.facts.push(fact);
      byRow.set(row, removal);
    }
    this.waiting = [];
    this.held.clear();
    this.lost.clear();
    return [...byRow.values()];
  }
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
