/**
 * Which provider pages the latest price syncs could not read. A sync stores
 * pages_read, pages_gone and pages_unread in scrape_runs.metadata, and a reason
 * for each problem in scrape_runs.errors. Runs from before 29 December 2026
 * hold no page counts: those providers show as not recorded, never as fine.
 */
import { newestRunPerPart, type SyncRunRow } from "./biomarker-comparison";

export interface PageReadRun extends SyncRunRow {
  status: string;
  errors: unknown;
  pages_read: unknown;
  pages_gone: unknown;
  pages_unread: unknown;
  problem_count: unknown;
}

export interface PageProblem {
  providerId: string;
  message: string;
  url: string | null;
  test: string | null;
}

export interface ProviderPageReads {
  providerId: string;
  /** Null when the latest sync recorded no page counts. */
  read: number | null;
  gone: number;
  unread: number;
  /** Every problem, listed below or not. */
  problems: number;
}

export interface PageReads {
  providers: ProviderPageReads[];
  problems: PageProblem[];
}

const count = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

function problemsOf(run: PageReadRun): PageProblem[] {
  if (!Array.isArray(run.errors)) return [];
  return run.errors.map((item: unknown): PageProblem => {
    const problem: Record<string, unknown> =
      item !== null && typeof item === "object"
        ? { ...item }
        : { message: item };
    return {
      providerId: run.provider_id,
      message: text(problem["message"]) ?? "The sync gave no reason.",
      url: text(problem["url"]),
      test: text(problem["test"]),
    };
  });
}

export function summarisePageReads(runs: readonly PageReadRun[]): PageReads {
  const latest = newestRunPerPart(runs);
  const ids = [...new Set(latest.map((run) => run.provider_id))].sort();
  const problems = latest.flatMap(problemsOf);
  return {
    providers: ids.map((providerId) => {
      const own = latest.filter((run) => run.provider_id === providerId);
      const sum = (key: "pages_read" | "pages_gone" | "pages_unread") =>
        own.reduce((total, run) => total + (count(run[key]) ?? 0), 0);
      return {
        providerId,
        // One part without counts makes the total unknown, not smaller.
        read: own.every((run) => count(run.pages_read) !== null)
          ? sum("pages_read")
          : null,
        gone: sum("pages_gone"),
        unread: sum("pages_unread"),
        problems: own.reduce(
          (total, run) =>
            total + (count(run.problem_count) ?? problemsOf(run).length),
          0,
        ),
      };
    }),
    problems,
  };
}
