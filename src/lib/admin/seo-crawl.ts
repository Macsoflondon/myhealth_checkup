/**
 * The page check behind Crux Control, SEO status.
 *
 * Several pages are requested at once and answer in any order. The list handed
 * to `onProgress` always has one entry per page, in sitemap order: a page still
 * in flight stays "pending". (The first version wrote answers into an empty
 * array by index, so a page that answered before an earlier one left a hole,
 * and the section crashed on the first render that read it.)
 */
export type CheckState = "pending" | "ok" | "fail" | "warn";

export interface RouteCheck {
  path: string;
  status: CheckState;
  httpStatus?: number;
  note?: string;
  /** The address answered by sending the reader to another one. */
  moved?: boolean;
}

export interface PageAnswer {
  ok: boolean;
  /** 0 when the request never got an answer. */
  status: number;
  text: string;
  /**
   * The page answered 200 but its data did not load (header x-mhc-degraded),
   * which the health check counts as down too.
   */
  degraded?: boolean;
  /** Where the address sent the reader, when that is another page. */
  movedTo?: string;
}

/** Sent by the server on a page whose data did not load. */
const DEGRADED_HEADER = "x-mhc-degraded";

/**
 * Asks for one page and reads its status, not its body: the check needs the
 * answer only, and a whole page is some hundred kilobytes.
 */
export async function askPage(
  path: string,
  signal: AbortSignal,
): Promise<PageAnswer> {
  if (/^https?:\/\//i.test(path))
    return {
      ok: false,
      status: 0,
      text: "This address is on another site and was not opened.",
    };
  try {
    const res = await fetch(path, { cache: "no-store", signal });
    void res.body?.cancel().catch(() => undefined);
    return {
      ok: res.ok,
      status: res.status,
      text: res.ok ? "" : `The page answered ${res.status}.`,
      degraded: res.ok && res.headers.has(DEGRADED_HEADER),
      // The browser follows a redirect and gives the status of the page at its
      // end, so without this an address that moved reads as fine.
      ...(res.ok && res.redirected
        ? { movedTo: new URL(res.url).pathname }
        : {}),
    };
  } catch {
    // The browser's own words ("Failed to fetch") say nothing to an admin.
    return { ok: false, status: 0, text: "No answer came." };
  }
}

export interface RobotsGroup {
  agents: string[];
  disallow: string[];
  allow: string[];
}

/** User-agent lines that follow each other share the rules after them. */
export function parseRobots(text: string): {
  groups: RobotsGroup[];
  sitemap?: string;
} {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let naming = false;
  let sitemap: string | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === "user-agent") {
      if (current && naming) current.agents.push(value);
      else {
        current = { agents: [value], disallow: [], allow: [] };
        groups.push(current);
      }
      naming = true;
      continue;
    }
    // A sitemap line belongs to no group and does not end one.
    if (key === "sitemap") {
      sitemap = value;
      continue;
    }
    naming = false;
    if (key === "disallow") current?.disallow.push(value);
    else if (key === "allow") current?.allow.push(value);
  }
  return { groups, sitemap };
}

export const CRAWL_CONCURRENCY = 6;

export async function crawlPaths(
  paths: readonly string[],
  fetchPage: (path: string) => Promise<PageAnswer>,
  onProgress: (checks: RouteCheck[]) => void,
  options: { concurrency?: number; shouldStop?: () => boolean } = {},
): Promise<RouteCheck[]> {
  const concurrency = Math.max(1, options.concurrency ?? CRAWL_CONCURRENCY);
  const shouldStop = options.shouldStop ?? (() => false);
  const checks: RouteCheck[] = paths.map((path) => ({
    path,
    status: "pending",
  }));
  onProgress([...checks]);

  let next = 0;
  async function worker() {
    while (next < paths.length && !shouldStop()) {
      const mine = next++;
      const path = paths[mine];
      const answer = await fetchPage(path);
      if (shouldStop()) return;
      checks[mine] = {
        path,
        status:
          answer.degraded || answer.movedTo
            ? "warn"
            : answer.ok
              ? "ok"
              : answer.status === 0
                ? "warn"
                : "fail",
        httpStatus: answer.status || undefined,
        note: answer.degraded
          ? "The page opened, but its data did not load."
          : answer.movedTo
            ? `It sends the reader to ${answer.movedTo}. The sitemap should list that address.`
            : answer.ok
              ? undefined
              : answer.text.slice(0, 140),
        ...(answer.movedTo ? { moved: true } : {}),
      };
      onProgress([...checks]);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return [...checks];
}
