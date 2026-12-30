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
}

export interface PageAnswer {
  ok: boolean;
  /** 0 when the request never got an answer. */
  status: number;
  text: string;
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
        status: answer.ok ? "ok" : answer.status === 0 ? "warn" : "fail",
        httpStatus: answer.status || undefined,
        note: answer.ok ? undefined : answer.text.slice(0, 140),
      };
      onProgress([...checks]);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return [...checks];
}
