// Which article pages of a sitemap one run reads. A provider with no feed is
// read page by page, slowly, so a run takes only some of its articles.
//
// Imports nothing, so Deno and Vitest both load it.

export interface SitemapEntry {
  loc: string;
  /** When the page last changed. Never a publication date. */
  lastmod: string | null;
}

/**
 * Articles we do not hold first, newest change first, then the stored ones
 * that went longest without being read. New articles take at most two thirds
 * of a run, so a page that can never be stored cannot keep the rest unread.
 */
export function articlesToRead(
  entries: readonly SitemapEntry[],
  lastSeen: ReadonlyMap<string, string>,
  limit: number,
): SitemapEntry[] {
  const unique = [...new Map(entries.map((e) => [e.loc, e])).values()];
  const fresh = unique
    .filter((entry) => !lastSeen.has(entry.loc))
    .sort((a, b) => (b.lastmod ?? "").localeCompare(a.lastmod ?? ""));
  const held = unique
    .filter((entry) => lastSeen.has(entry.loc))
    .sort((a, b) =>
      (lastSeen.get(a.loc) ?? "").localeCompare(lastSeen.get(b.loc) ?? ""),
    );
  const kept = Math.min(held.length, Math.floor(limit / 3));
  const first = fresh.slice(0, limit - kept);
  return [...first, ...held.slice(0, limit - first.length)];
}
