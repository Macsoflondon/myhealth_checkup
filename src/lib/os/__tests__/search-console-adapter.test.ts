import { describe, expect, it } from "vitest";
import { getOsPlugin } from "../../../../supabase/functions/_shared/os/catalog";
import { adapter } from "../../../../supabase/functions/os-plugins/adapters/search-console";
import type { AdapterContext } from "../../../../supabase/functions/os-plugins/adapters/types";

const SITE = "https://myhealthcheckup.co.uk/";

/** Google's side: the newest published day, and every request it got. */
function google(newestDay: string) {
  const asked: string[] = [];
  const run = (previous: Record<string, unknown>, site = SITE) =>
    adapter.sync({
      plugin: getOsPlugin("search_console")!,
      config: { site_url: site },
      secrets: { LOVABLE_API_KEY: "k", GOOGLE_SEARCH_CONSOLE_API_KEY: "c" },
      http: {
        raw: () => Promise.reject(new Error("not used")),
        json: (async (_url: string, init: { body: string }) => {
          const [dimension] = JSON.parse(init.body).dimensions as string[];
          asked.push(dimension!);
          const key =
            dimension === "date"
              ? newestDay
              : dimension === "query"
                ? "thyroid test"
                : `${SITE}compare`;
          return {
            rows: [
              {
                keys: [key],
                clicks: 2,
                impressions: 40,
                ctr: 0.05,
                position: 7,
              },
            ],
          };
        }) as unknown as AdapterContext["http"]["json"],
      },
      db: { rpc: () => Promise.resolve({ data: null, error: null }) },
      previous,
      now: new Date("2026-12-30T12:23:00Z"),
    });
  return { asked, run };
}
const stored = (out: Awaited<ReturnType<typeof adapter.sync>>) =>
  Object.fromEntries(out.datasets.map((d) => [d.dataset, d.payload]));

describe("Search Console sync", () => {
  it("reads the top lists once for each day Google publishes", async () => {
    const first = google("2026-12-27");
    const before = stored(await first.run({}));
    expect(first.asked).toHaveLength(7);

    const sameDay = google("2026-12-27");
    const again = await sameDay.run(before);
    expect(sameDay.asked).toEqual(["date"]);
    expect(stored(again)).toEqual(before);
    expect(again.datasets.map((d) => d.period_end)).toEqual([
      "2026-12-27",
      "2026-12-27",
      "2026-12-27",
    ]);

    const nextDay = google("2026-12-28");
    await nextDay.run(before);
    expect(nextDay.asked).toHaveLength(7);
  });

  it("reads them again for another property or an incomplete copy", async () => {
    const before = stored(await google("2026-12-27").run({}));
    const other = google("2026-12-27");
    await other.run(before, "https://www.myhealthcheckup.co.uk/");
    expect(other.asked).toHaveLength(7);
    for (const broken of [
      { ...before, top_pages: undefined },
      { ...before, top_queries: { ranges: {} } },
      // Stored before the lists said which day they reach.
      {
        ...before,
        top_queries: {
          ranges: (before.top_queries as { ranges: object }).ranges,
        },
      },
    ]) {
      const g = google("2026-12-27");
      await g.run(broken);
      expect(g.asked).toHaveLength(7);
    }
  });
});
