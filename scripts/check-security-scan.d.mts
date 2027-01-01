export type ScanVerdict = {
  problems: string[];
  gone: string[];
  /** How many of the first problems name a finding. Those are never printed. */
  named: number;
};
export function judgeScan(
  scan: unknown,
  rows: unknown,
  accepted: Record<string, string>,
): ScanVerdict;
export function publicLines(verdict: ScanVerdict): string[];
