/**
 * Which listing cards get their heavy details (provider description, biomarker
 * list, collection options) in the server-rendered page. The rest load after
 * hydration, so the HTML embeds first-screen data only.
 */
export const FIRST_SCREEN_CARDS = 12;

interface DetailCandidate {
  id: string | number;
  popular?: boolean;
  detailsDeferred?: boolean;
}

/** Ids of the deferred-detail cards among the first cards in default order (popular first). */
export function firstScreenDetailIds(
  tests: readonly DetailCandidate[],
  limit = FIRST_SCREEN_CARDS,
): string[] {
  return [...tests]
    .sort((a, b) => (b.popular ? 1 : 0) - (a.popular ? 1 : 0))
    .slice(0, limit)
    .filter((test) => test.detailsDeferred)
    .map((test) => String(test.id));
}
