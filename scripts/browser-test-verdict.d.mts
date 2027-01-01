export interface Verdict {
  ok: boolean;
  /** Tests that gave a result, skipped ones left out. */
  ran: number;
  passed: number;
  flaky: number;
  skipped: number;
  failed: { name: string; error: string; unknown: string[] }[];
  /** Failed for an object a migration of the pull request adds. */
  waiting: { name: string; error: string; reasons: string[] }[];
  /** Cut off, or behind a set-up that broke. */
  notRun: string[];
  /** Faults of the run itself, such as a spec that does not load. */
  errors: string[];
}

export declare const missingNames: (reason: string) => string[];
export declare const addedNames: (sql: string) => Set<string>;
export declare const judge: (
  report: object,
  event: string,
  added?: string,
) => Verdict;
export declare const summary: (result: Verdict, event: string) => string;
