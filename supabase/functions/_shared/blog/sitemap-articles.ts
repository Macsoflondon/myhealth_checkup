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
 * Articles we do not hold first, newest change first, then a share of the
 * stored ones that moves on each day, so all are read in turn. New articles
 * take at most two thirds of a run, so a page that can never be stored cannot
 * keep the rest unread. `day` is any number that goes up by one each day. The
 * turn never depends on last_seen_at: that says when the provider last listed
 * an article, and it moves every day for all of them.
 */
export function articlesToRead(
  entries: readonly SitemapEntry[],
  stored: ReadonlySet<string>,
  limit: number,
  day: number,
): SitemapEntry[] {
  const unique = [...new Map(entries.map((e) => [e.loc, e])).values()];
  const fresh = unique
    .filter((entry) => !stored.has(entry.loc))
    .sort((a, b) => (b.lastmod ?? "").localeCompare(a.lastmod ?? ""));
  const held = unique
    .filter((entry) => stored.has(entry.loc))
    .sort((a, b) => a.loc.localeCompare(b.loc));
  const kept = Math.min(held.length, Math.floor(limit / 3));
  const first = fresh.slice(0, limit - kept);
  const room = Math.min(held.length, limit - first.length);
  const from = held.length > 0 ? (day * room) % held.length : 0;
  return [
    ...first,
    ...[...held.slice(from), ...held.slice(0, from)].slice(0, room),
  ];
}
