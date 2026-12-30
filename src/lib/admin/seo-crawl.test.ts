import { describe, expect, it } from "vitest";
import { crawlPaths, type PageAnswer, type RouteCheck } from "./seo-crawl";

/** A fetch whose answers the test releases by hand, in any order. */
function manualFetch() {
  const waiting = new Map<string, (answer: PageAnswer) => void>();
  return {
    fetchPage: (path: string) =>
      new Promise<PageAnswer>((resolve) => waiting.set(path, resolve)),
    answer: (path: string, answer: PageAnswer) => {
      const resolve = waiting.get(path);
      if (!resolve) throw new Error(`${path} was not requested`);
      resolve(answer);
    },
    requested: () => [...waiting.keys()],
  };
}
const OK: PageAnswer = { ok: true, status: 200, text: "" };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("crawlPaths", () => {
  it("keeps one entry per page when a later page answers first", async () => {
    const net = manualFetch();
    const seen: RouteCheck[][] = [];
    const run = crawlPaths(["/a", "/b", "/c"], net.fetchPage, (c) =>
      seen.push(c),
    );
    await tick();
    net.answer("/c", OK);
    await tick();

    const afterFirstAnswer = seen[seen.length - 1];
    expect(afterFirstAnswer).toHaveLength(3);
    // No holes: every entry is an object the screen can read.
    expect(afterFirstAnswer.every((c) => typeof c?.status === "string")).toBe(
      true,
    );
    expect(afterFirstAnswer.map((c) => c.status)).toEqual([
      "pending",
      "pending",
      "ok",
    ]);

    net.answer("/a", { ok: false, status: 404, text: "Not found" });
    net.answer("/b", { ok: false, status: 0, text: "Failed to fetch" });
    const final = await run;
    expect(final).toEqual([
      { path: "/a", status: "fail", httpStatus: 404, note: "Not found" },
      {
        path: "/b",
        status: "warn",
        httpStatus: undefined,
        note: "Failed to fetch",
      },
      { path: "/c", status: "ok", httpStatus: 200, note: undefined },
    ]);
  });

  it("asks for no more than the limit at once and visits every page", async () => {
    const paths = Array.from({ length: 20 }, (_, i) => `/p${i}`);
    let inFlight = 0;
    let most = 0;
    const final = await crawlPaths(
      paths,
      async () => {
        inFlight++;
        most = Math.max(most, inFlight);
        await tick();
        inFlight--;
        return OK;
      },
      () => {},
      { concurrency: 4 },
    );
    expect(most).toBe(4);
    expect(final.map((c) => c.path)).toEqual(paths);
    expect(final.every((c) => c.status === "ok")).toBe(true);
  });

  it("stops asking once told to, and leaves the rest pending", async () => {
    let stop = false;
    let asked = 0;
    const final = await crawlPaths(
      ["/a", "/b", "/c", "/d"],
      async () => {
        asked++;
        stop = true;
        return OK;
      },
      () => {},
      { concurrency: 1, shouldStop: () => stop },
    );
    expect(asked).toBe(1);
    expect(final.map((c) => c.status)).toEqual([
      "pending",
      "pending",
      "pending",
      "pending",
    ]);
  });

  it("reports an empty list for an empty sitemap", async () => {
    const seen: RouteCheck[][] = [];
    expect(
      await crawlPaths(
        [],
        async () => OK,
        (c) => seen.push(c),
      ),
    ).toEqual([]);
    expect(seen).toEqual([[]]);
  });
});
