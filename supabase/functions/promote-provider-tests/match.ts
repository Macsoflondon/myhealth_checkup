// Which tests_master row a provider listing belongs to. Pure, so Deno tests
// and Vitest can load it.
//
// Until 16/12/2026 the job compared a listing with 50 unordered masters of
// its category. general-health holds over 250, so a master outside that
// sample was "missing" and the job inserted a copy on every run (136 copies
// of nine names between 23 and 26 Aug 2026). The order here makes that
// impossible:
//   1. the active master this listing is already mapped to;
//   2. the oldest active master with exactly the same name, in any category;
//   3. the best fuzzy match (0.7 or more) among every active master of the
//      listing's category, the oldest on a tie;
//   4. none: the caller creates one.

export interface MasterRow {
  id: string;
  test_name: string;
  category: string;
  created_at: string;
}

export const FUZZY_THRESHOLD = 0.7;

export function normaliseName(name: string): string {
  return name
    .toLowerCase()
    .replace(
      /\b(blood\s*test|home\s*test\s*kit|home\s*kit|test\s*kit|panel|profile|screen|screening)\b/gi,
      "",
    )
    .replace(/\s*\|.*$/g, "")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Dice coefficient on bigrams: close enough to trigram for these names. */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const bigrams = (s: string) => {
    const out = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      out.set(g, (out.get(g) || 0) + 1);
    }
    return out;
  };
  const A = bigrams(a);
  const B = bigrams(b);
  let inter = 0;
  let total = 0;
  for (const [k, v] of A) {
    total += v;
    const other = B.get(k);
    if (other !== undefined) inter += Math.min(v, other);
  }
  for (const v of B.values()) total += v;
  return total === 0 ? 0 : (2 * inter) / total;
}

const exactKey = (name: string): string =>
  name.trim().toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ");

const oldestFirst = (a: MasterRow, b: MasterRow): number =>
  a.created_at < b.created_at
    ? -1
    : a.created_at > b.created_at
      ? 1
      : a.id < b.id
        ? -1
        : 1;

/**
 * The master a listing maps to, or null when one must be created.
 * `masters` holds every ACTIVE master; `mappedMasterIds` the masters this
 * listing is already mapped to (inactive ones are ignored).
 */
export function pickMaster(
  listing: { test_name: string; canonical_category: string },
  masters: readonly MasterRow[],
  mappedMasterIds: readonly string[] = [],
): string | null {
  const mapped = masters
    .filter((m) => mappedMasterIds.includes(m.id))
    .sort(oldestFirst);
  if (mapped[0]) return mapped[0].id;
  const key = exactKey(listing.test_name);
  const exact = masters
    .filter((m) => exactKey(m.test_name) === key)
    .sort(oldestFirst);
  if (exact[0]) return exact[0].id;
  const norm = normaliseName(listing.test_name);
  if (!norm) return null;
  let best: { master: MasterRow; score: number } | null = null;
  for (const master of masters) {
    if (master.category !== listing.canonical_category) continue;
    const score = similarity(norm, normaliseName(master.test_name));
    if (score < FUZZY_THRESHOLD) continue;
    if (
      !best ||
      score > best.score ||
      (score === best.score && oldestFirst(master, best.master) < 0)
    )
      best = { master, score };
  }
  return best ? best.master.id : null;
}
