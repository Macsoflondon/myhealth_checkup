import type { BiomarkerDifference } from "./biomarker-comparison";

/**
 * When the provider's list may replace ours on a test. The change goes live,
 * so it is refused when the provider's list holds a known page label, the
 * comparison is old, or our list has changed since it was made.
 */
export const APPLY_MAX_AGE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

const normalise = (label: string): string =>
  label.replace(/\s+/g, " ").trim().toLowerCase();

export const junkLabelSet = (labels: readonly string[]): Set<string> =>
  new Set(labels.map(normalise));

/** The same names, whatever their order, spacing or capitals. */
export function sameNames(a: readonly string[], b: readonly string[]): boolean {
  const left = a.map(normalise).sort();
  const right = b.map(normalise).sort();
  return (
    left.length === right.length && left.every((name, i) => name === right[i])
  );
}

export interface ApplyCheck {
  difference: Pick<BiomarkerDifference, "stored" | "provider">;
  /** When the sync that found the difference finished. */
  checkedAt: string | null;
  /** The list we hold now. */
  currentList: readonly string[];
  junkLabels: ReadonlySet<string>;
  now: number;
}

/** Why the provider's list cannot be used, or null when it can. */
export function applyBlockReason({
  difference,
  checkedAt,
  currentList,
  junkLabels,
  now,
}: ApplyCheck): string | null {
  if (!difference.provider?.length)
    return "The provider states a number only, so there is no list to use.";
  const junk = difference.provider.find((label) =>
    junkLabels.has(normalise(label)),
  );
  if (junk)
    return `The provider's list holds "${junk.trim()}", which is a page label and not a biomarker.`;
  if (!sameNames(currentList, difference.stored ?? []))
    return "Our list has changed since this check. Check the provider again first.";
  const age = now - Date.parse(checkedAt ?? "");
  if (!(age <= APPLY_MAX_AGE_DAYS * DAY_MS))
    return `This check is more than ${APPLY_MAX_AGE_DAYS} days old. Check the provider again first.`;
  return null;
}
