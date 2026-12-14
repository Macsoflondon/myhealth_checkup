/**
 * When "Apply scraped values" is allowed on a biomarker audit row.
 * Apply overwrites a live listing's biomarker list, so a row is blocked when
 * its scraped list holds a known junk label, its run reported an error, or
 * the run is more than 14 days old.
 */
export const AUDIT_APPLY_MAX_AGE_DAYS = 14;
export const AUDIT_OLDER_RUNS_AFTER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface AuditRuleRow {
  delta: string;
  notes: string | null;
  created_at: string;
  scraped_biomarkers: string[] | null;
}

const normalise = (label: string): string =>
  label.replace(/\s+/g, " ").trim().toLowerCase();

export const auditRunAgeDays = (createdAt: string, now: number): number =>
  (now - Date.parse(createdAt)) / DAY_MS;

export const isOlderAuditRun = (createdAt: string, now: number): boolean =>
  auditRunAgeDays(createdAt, now) > AUDIT_OLDER_RUNS_AFTER_DAYS;

const ERROR_NOTE = /\b(?:error|failed|failure|timeout|timed out|4\d\d|5\d\d)\b/i;

/** The reason Apply is disabled for a row, or null when it may be applied. */
export function auditApplyBlockReason(
  row: AuditRuleRow,
  junkLabels: ReadonlySet<string>,
  now: number,
): string | null {
  const junk = (row.scraped_biomarkers ?? []).find((label) =>
    junkLabels.has(normalise(label)),
  );
  if (junk)
    return `Apply is off: the scraped list contains "${junk.trim()}", a known junk label.`;
  if (row.delta === "extraction-failed" || (row.notes && ERROR_NOTE.test(row.notes)))
    return "Apply is off: this audit run reported an error.";
  if (auditRunAgeDays(row.created_at, now) > AUDIT_APPLY_MAX_AGE_DAYS)
    return `Apply is off: this run is more than ${AUDIT_APPLY_MAX_AGE_DAYS} days old. Run a new audit first.`;
  return null;
}

export const junkLabelSet = (labels: readonly string[]): Set<string> =>
  new Set(labels.map(normalise));
