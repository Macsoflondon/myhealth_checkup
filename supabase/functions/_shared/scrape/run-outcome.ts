// What one sync run could really read, and the run status that follows.
//
// scrape_runs.status decides two things. The delisting job acts only after a
// "success", and the health check takes "success" and "partial" as signs of
// life. So the status has to be honest:
//  - a page that answers 404 or 410 has answered: a few of them are removed
//    tests, not failures, and the run is still a "success";
//  - when more than three pages, and more than a quarter, are gone the provider
//    has probably changed its addresses: the run is "partial";
//  - a product page that states no price has answered too: the provider is not
//    selling that test now. The same limit holds: when many pages lose their
//    price at once, our reading is in doubt and the run is "partial";
//  - any other page that gave nothing makes the run "partial" and is named;
//  - a run that could not read its source, or read no page, is an "error".
//
// Imports nothing from Deno, npm or esm.sh, so Vitest can load it too.
import { PRICES_HELD } from "./listing-rules.ts";

export type RunStatus = "success" | "partial" | "error";

export interface RunProblem {
  message: string;
  url?: string;
  test?: string;
}

/** Stands where an HTTP status would: robots.txt closes this address to us. */
export const ROBOTS_REFUSED = -1;

const MAX_PROBLEMS = 50;
const MESSAGE_LENGTH = 300;
/** This many pages gone is always "a few", however short the run's window is. */
const FEW_GONE = 3;
/** Above this share the provider has moved its pages, not removed its tests. */
const GONE_LIMIT = 0.25;

/** What happens to a listed test whose page is gone, for the review items. */
export const HIDDEN_LATER =
  "The listing is hidden after 72 hours, once a full round of syncs has read the provider's pages.";
/** The same for a test the provider shows without a price. */
export const NO_PRICE = `The provider shows this test without a price. ${HIDDEN_LATER}`;

export class RunOutcome {
  private readonly problems: RunProblem[] = [];
  /** Why the run held its prices back, when it did. */
  private held: RunProblem[] = [];
  private problemCount = 0;
  private readCount = 0;
  private goneCount = 0;
  private unpricedCount = 0;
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

  /** The provider shows the test and states no price for it. */
  unpriced(): void {
    this.unpricedCount++;
  }

  /** A page or product that should have been read was not. */
  unread(problem: RunProblem): void {
    this.unreadCount++;
    this.problem(problem);
  }

  /** Something else went wrong, such as a refused write. */
  problem(problem: RunProblem): void {
    this.problemCount++;
    const kept = {
      ...problem,
      message: problem.message.slice(0, MESSAGE_LENGTH),
    };
    // Why no price was written comes first, however many pages failed before
    // it: past the limit it would be dropped, and the run would look ordinary.
    if (kept.message.includes(PRICES_HELD)) this.held = [kept];
    else if (this.problems.length < MAX_PROBLEMS) this.problems.push(kept);
  }

  /** The feed, sitemap or stored catalogue could not be read at all. */
  noSource(message: string): void {
    this.sourceFailed = true;
    this.problem({ message });
  }

  private get asked(): number {
    return (
      this.readCount + this.goneCount + this.unpricedCount + this.unreadCount
    );
  }

  /** Said once each, when there are too many to believe every one. */
  private get doubts(): RunProblem[] {
    const { asked } = this;
    const many = (count: number) =>
      count > Math.max(FEW_GONE, asked * GONE_LIMIT);
    return [
      ...(many(this.goneCount)
        ? [
            {
              message: `${this.goneCount} of ${asked} pages no longer exist, so the provider may have changed its addresses`,
            },
          ]
        : []),
      ...(many(this.unpricedCount)
        ? [
            {
              message: `${this.unpricedCount} of ${asked} tests show no price, so the provider may have changed its pages`,
            },
          ]
        : []),
    ];
  }

  get status(): RunStatus {
    if (this.sourceFailed) return "error";
    if (this.readCount === 0 && this.asked > 0) return "error";
    return this.problemCount > 0 || this.doubts.length > 0
      ? "partial"
      : "success";
  }

  /** For scrape_runs.errors: at most 50, the count is in the metadata. */
  get errors(): RunProblem[] {
    return [...this.held, ...this.doubts, ...this.problems].slice(
      0,
      MAX_PROBLEMS,
    );
  }

  /** Merge into scrape_runs.metadata. */
  metadata(): {
    pages_read: number;
    pages_gone: number;
    pages_unread: number;
    /** Left out when there is none. */
    pages_without_price?: number;
    problem_count: number;
  } {
    return {
      pages_read: this.readCount,
      pages_gone: this.goneCount,
      pages_unread: this.unreadCount,
      ...(this.unpricedCount > 0
        ? { pages_without_price: this.unpricedCount }
        : {}),
      problem_count: this.problemCount + this.doubts.length,
    };
  }
}

/**
 * How a finished run answers its caller. A run that could not read its
 * source ("error") answers 502 with its first problem as one sentence, so
 * the function log, the manual sync panel and the health check all record a
 * failed call. Until 30/12/2026 every run answered 200, and a run that read
 * nothing counted as a successful call. A partial run did part of its work
 * and still answers 200: scrape_runs carries what it missed.
 */
export function runAnswer(
  status: RunStatus,
  errors: readonly RunProblem[],
): { httpStatus: 200 | 502; error?: string } {
  if (status !== "error") return { httpStatus: 200 };
  const first = errors[0];
  if (!first)
    return { httpStatus: 502, error: "The run failed and gave no reason." };
  const where = first.url ?? first.test;
  const more = errors.length > 1 ? `, and ${errors.length - 1} more` : "";
  return {
    httpStatus: 502,
    error: `The run failed: ${first.message}${where ? ` (${where})` : ""}${more}.`,
  };
}

/**
 * Why a page counts as unread, in plain words: this text reaches the owner's
 * alert email. The code the site answered is in the function log.
 */
export function unreadReason(status: number): string {
  if (status === ROBOTS_REFUSED)
    return "the provider's robots.txt asks automated readers not to open it";
  if (status === 0) return "the page did not answer";
  if (status === 401 || status === 403)
    return "the provider refused to show us the page";
  if (status === 404 || status === 410) return "the page does not exist";
  if (status === 429) return "the provider asked us to slow down";
  return status >= 500
    ? "the provider's site had a fault"
    : "the page could not be opened";
}
