/**
 * Which critical safety events have not been announced by the alert sound yet.
 *
 * The sound used to follow "the newest critical event". Events are ordered by
 * when they were last seen, and the clustering job moves that time on every
 * run, so with two critical incidents open the newest one kept changing: the
 * sound repeated for nothing, played when an incident was closed, and stayed
 * silent for a new incident listed below an older one. Each id is now
 * announced once.
 */
export function unannouncedCritical(
  criticalIds: readonly string[],
  announced: ReadonlySet<string>,
): string[] {
  return criticalIds.filter((id) => !announced.has(id));
}
