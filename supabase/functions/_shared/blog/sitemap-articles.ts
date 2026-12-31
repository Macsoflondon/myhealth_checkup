// Which article pages of a sitemap one run reads, and which stored articles a
// provider's sitemap still lists. A provider with no feed is read page by page,
// slowly, so a run takes only some of its articles.
//
// Imports only the entity decoder, so Deno and Vitest both load it.
import { decodeEntities } from "./decode-entities.ts";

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

/** Every address a sitemap, or a sitemap index, names. */
const addresses = (xml: string): URL[] =>
  [...xml.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)].flatMap((match) => {
    try {
      const text = (match[1] ?? "")
        .replace(/^\s*<!\[CDATA\[/, "")
        .replace(/\]\]>\s*$/, "");
      return [new URL(decodeEntities(text).trim())];
    } catch {
      return [];
    }
  });

/** More parts than this is not one shop's list of articles. */
const MAX_PARTS = 10;

/** The parts of a sitemap index that list articles, on the same site only. */
export function articleParts(
  xml: string,
  indexUrl: string,
  part: string,
): string[] {
  const { origin } = new URL(indexUrl);
  const parts = addresses(xml).filter(
    (url) => url.origin === origin && url.pathname.startsWith(part),
  );
  return [...new Set(parts.map((url) => url.href))].slice(0, MAX_PARTS);
}

/** One article, whatever way its address is written. */
function articleKey(url: URL): string {
  let path = url.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // A stray "%" stays as it is.
  }
  return `${url.hostname.replace(/^www\./, "")}${path.replace(/\/+$/, "").toLowerCase()}`;
}

/** The stored addresses that these sitemaps still list, as stored. */
export function stillListed(
  stored: Iterable<string>,
  sitemaps: readonly string[],
): string[] {
  const listed = new Set(sitemaps.flatMap(addresses).map(articleKey));
  return [...stored].filter((address) => {
    try {
      return listed.has(articleKey(new URL(address)));
    } catch {
      return false;
    }
  });
}
