import { assertEquals } from "jsr:@std/assert@1.0.19";
import { articlesToRead } from "./sitemap-articles.ts";

const entry = (loc: string, lastmod: string | null = null) => ({
  loc,
  lastmod,
});
const locs = (entries: { loc: string }[]) => entries.map((e) => e.loc);

Deno.test("new articles come first, then those unread the longest", () => {
  const entries = [
    entry("old-a", "2026-12-24"),
    entry("new-early", "2026-12-07"),
    entry("old-b", "2026-12-01"),
    entry("new-late", "2026-12-20"),
    entry("new-undated"),
    entry("new-late", "2026-12-20"),
  ];
  const seen = new Map([
    ["old-a", "2026-12-28T04:00:00Z"],
    ["old-b", "2026-12-29T04:00:00Z"],
    ["gone", "2026-11-26T04:00:00Z"],
  ]);
  assertEquals(locs(articlesToRead(entries, seen, 10)), [
    "new-late",
    "new-early",
    "new-undated",
    "old-a",
    "old-b",
  ]);
  // A third of the run stays with stored articles.
  assertEquals(locs(articlesToRead(entries, seen, 3)), [
    "new-late",
    "new-early",
    "old-a",
  ]);
});

Deno.test("every article is read in turn over a few runs", () => {
  const entries = Array.from({ length: 128 }, (_, i) => entry(`a${i}`));
  const seen = new Map<string, string>();
  let runs = 0;
  while (seen.size < entries.length && runs < 20) {
    runs++;
    for (const { loc } of articlesToRead(entries, seen, 30))
      seen.set(loc, String(runs).padStart(3, "0"));
  }
  assertEquals([seen.size, runs], [128, 6]);
  assertEquals(articlesToRead([], seen, 30), []);
});
