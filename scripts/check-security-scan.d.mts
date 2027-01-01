interface ScanVerdict {
  problems: string[];
  gone: string[];
  /** How many of the first problems name a finding. */
  named: number;
}

export function judgeScan(
  scan: unknown,
  rows: unknown,
  accepted: Record<string, string>,
): ScanVerdict;

export function publicLines(verdict: ScanVerdict): string[];
