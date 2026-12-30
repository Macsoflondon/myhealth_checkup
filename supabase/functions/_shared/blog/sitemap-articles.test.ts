import { assertEquals } from "jsr:@std/assert@1.0.19";
import { articlesToRead } from "./sitemap-articles.ts";

const entry = (loc: string, lastmod: string | null = null) => ({
  loc,
  lastmod,
});
const locs = (entries: { loc: string }[]) => entries.map((e) => e.loc);

Deno.test("new articles come first, then stored ones in turn", () => {
  const entries = [
    entry("old-a", "2026-12-24"),
    entry("new-early", "2026-12-07"),
    entry("old-b", "2026-12-01"),
    entry("new-late", "2026-12-20"),
    entry("new-undated"),
    entry("new-late", "2026-12-20"),
  ];
  const stored = new Set(["old-a", "old-b", "gone"]);
  assertEquals(locs(articlesToRead(entries, stored, 10, 0)), [
    "new-late",
    "new-early",
    "new-undated",
    "old-a",
    "old-b",
  ]);
  // A third of the run stays with stored articles, a different one each day.
  assertEquals(locs(articlesToRead(entries, stored, 3, 0)), [
    "new-late",
    "new-early",
    "old-a",
  ]);
  assertEquals(locs(articlesToRead(entries, stored, 3, 1)).at(-1), "old-b");
});

Deno.test("every stored article is read within a week", () => {
  const entries = Array.from({ length: 128 }, (_, i) => entry(`a${i}`));
  const stored = new Set(entries.map(({ loc }) => loc));
  // Whatever day the week starts on.
  for (const start of [0, 3, 20817]) {
    const read = new Set<string>();
    for (let day = start; day < start + 7; day++)
      for (const { loc } of articlesToRead(entries, stored, 30, day))
        read.add(loc);
    assertEquals(read.size, 128);
  }
  assertEquals(articlesToRead([], stored, 30, 5), []);
});
