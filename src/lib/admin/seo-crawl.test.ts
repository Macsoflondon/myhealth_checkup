import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  askPage,
  crawlPaths,
  parseRobots,
  type PageAnswer,
  type RouteCheck,
} from "./seo-crawl";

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

describe("askPage", () => {
  afterEach(() => vi.unstubAllGlobals());
  const never = new AbortController().signal;

  it("reads the answer and leaves the body alone", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream({ cancel });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body)),
    );
    expect(await askPage("/a", never)).toMatchObject({ ok: true, status: 200 });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("does not call a page without its data fine", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response("x", { headers: { "x-mhc-degraded": "1" } }),
    );
    const [check] = await crawlPaths(
      ["/tests/thyroid"],
      (path) => askPage(path, never),
      () => {},
    );
    expect(check).toMatchObject({
      status: "warn",
      httpStatus: 200,
      note: "The page opened, but its data did not load.",
    });
  });

  it("does not call an address that moved fine", async () => {
    vi.stubGlobal("fetch", async () =>
      Object.defineProperties(new Response("x"), {
        redirected: { value: true },
        url: { value: "https://myhealthcheckup.co.uk/tests/thyroid?x=1" },
      }),
    );
    const [check] = await crawlPaths(
      ["/thyroid"],
      (path) => askPage(path, never),
      () => {},
    );
    expect(check).toMatchObject({
      status: "warn",
      moved: true,
      note: "It sends the reader to /tests/thyroid. The sitemap should list that address.",
    });
  });

  it("says no answer came in our words, not the browser's", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    expect((await askPage("/a", never)).text).toBe("No answer came.");
  });

  it("opens no address on another site, and names a missing page", async () => {
    const fetchMock = vi.fn(async () => new Response("no", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await askPage("https://other.example/", never)).status).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await askPage("/gone", never)).toMatchObject({
      ok: false,
      status: 404,
      text: "The page answered 404.",
    });
  });
});

describe("parseRobots", () => {
  it("gives agents named together the rules they share", () => {
    expect(
      parseRobots(
        "User-agent: A\n# note\nSitemap: https://x/s.xml\nUser-agent: B # both\nDisallow: /admin\nAllow: /\nUser-agent: C\nDisallow:\n",
      ),
    ).toEqual({
      groups: [
        { agents: ["A", "B"], disallow: ["/admin"], allow: ["/"] },
        { agents: ["C"], disallow: [""], allow: [] },
      ],
      sitemap: "https://x/s.xml",
    });
  });

  it("leaves no agent of our own robots.txt without rules", () => {
    const { groups, sitemap } = parseRobots(
      readFileSync("public/robots.txt", "utf8"),
    );
    expect(groups.length).toBeGreaterThan(2);
    for (const group of groups)
      expect(group.disallow, group.agents.join()).toContain("/control");
    expect(sitemap).toMatch(/sitemap\.xml$/);
  });
});
