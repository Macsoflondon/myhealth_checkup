export declare const APPEND_ONLY_SINCE: string;
export declare const APPEND_ONLY_LOGS: Record<string, string[]>;
export declare const appendOnlyViolations: (
  file: string,
  sql: string,
) => string[];
