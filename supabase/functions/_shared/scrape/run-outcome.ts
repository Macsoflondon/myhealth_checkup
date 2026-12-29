// What one sync run could really read, and the run status that follows.
//
// scrape_runs.status decides two things. The delisting job acts only after a
// "success", and the health check takes "success" and "partial" as signs of
// life. So the status has to be honest:
//  - a page that answers 404 or 410 has answered: it is not a failure;
//  - any other page that gave nothing makes the run "partial" and is named;
//  - a run that could not read its source, or read nothing, is an "error".
//
// Imports nothing, so Deno and Vitest both load it.

export type RunStatus = "success" | "partial" | "error";

export interface RunProblem {
  message: string;
  url?: string;
  test?: string;
}

const MAX_PROBLEMS = 50;
const MESSAGE_LENGTH = 300;

export class RunOutcome {
  private readonly problems: RunProblem[] = [];
  private problemCount = 0;
  private readCount = 0;
  private goneCount = 0;
  private unreadCount = 0;
  private sourceFailed = false;

  /** A page or product was read. */
  read(): void {
    this.readCount++;
  }

  /** The provider answered that the page does not exist. */
  gone(): void {
    this.goneCount++;
  }

  /** A page or product that should have been read was not. */
  unread(problem: RunProblem): void {
    this.unreadCount++;
    this.problem(problem);
  }

  /** Something else went wrong, such as a refused write. */
  problem(problem: RunProblem): void {
    this.problemCount++;
    if (this.problems.length < MAX_PROBLEMS)
      this.problems.push({
        ...problem,
        message: problem.message.slice(0, MESSAGE_LENGTH),
      });
  }

  /** The feed, sitemap or stored catalogue could not be read at all. */
  noSource(message: string): void {
    this.sourceFailed = true;
    this.problem({ message });
  }

  get status(): RunStatus {
    if (this.sourceFailed) return "error";
    if (this.unreadCount > 0 && this.readCount + this.goneCount === 0)
      return "error";
    return this.problemCount > 0 ? "partial" : "success";
  }

  /** For scrape_runs.errors: at most 50, the count is in the metadata. */
  get errors(): RunProblem[] {
    return [...this.problems];
  }

  /** Merge into scrape_runs.metadata. */
  metadata(): {
    pages_read: number;
    pages_gone: number;
    pages_unread: number;
    problem_count: number;
  } {
    return {
      pages_read: this.readCount,
      pages_gone: this.goneCount,
      pages_unread: this.unreadCount,
      problem_count: this.problemCount,
    };
  }
}

/** Why a page counts as unread, in plain words. */
export function unreadReason(status: number): string {
  return status === 0
    ? "the page did not answer"
    : `the page answered HTTP ${status}`;
}
