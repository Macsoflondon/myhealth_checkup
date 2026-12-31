import { assertEquals } from "jsr:@std/assert@1.0.19";
import {
  articleParts,
  articlesToRead,
  stillListed,
} from "./sitemap-articles.ts";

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

const index = (...urls: string[]) =>
  `<sitemapindex>${urls.map((url) => `<sitemap><loc>${url}</loc></sitemap>`).join("")}</sitemapindex>`;

Deno.test(
  "only the parts that list articles are read, on the same site",
  () => {
    const SHOP = "https://shop.test";
    assertEquals(
      articleParts(
        index(
          `${SHOP}/sitemap_products_1.xml?from=1&amp;to=2`,
          `${SHOP}/sitemap_blogs_1.xml?from=1&amp;to=2`,
          `${SHOP}/sitemap_blogs_2.xml`,
          `${SHOP}/sitemap_blogs_2.xml`,
          "https://elsewhere.test/sitemap_blogs_1.xml",
          "not an address",
        ),
        `${SHOP}/sitemap.xml`,
        "/sitemap_blogs_",
      ),
      [
        `${SHOP}/sitemap_blogs_1.xml?from=1&to=2`,
        `${SHOP}/sitemap_blogs_2.xml`,
      ],
    );
    assertEquals(
      articleParts("<html>", `${SHOP}/sitemap.xml`, "/sitemap_blogs_"),
      [],
    );
  },
);

Deno.test("an article is the same one however its address is written", () => {
  const stored = [
    "https://www.shop.test/blogs/news/iron",
    "https://shop.test/blogs/news/caf%C3%A9/",
    "https://shop.test/blogs/news/gone",
    "https://shop.test/blogs/news/iron-2",
    "not an address",
  ];
  const map = `<urlset>
    <url><loc>https://shop.test/blogs/news</loc></url>
    <url><loc><![CDATA[https://shop.test/blogs/news/iron/]]></loc></url>
    <url><loc>https://shop.test/blogs/news/café?a=1&amp;b=2</loc></url></urlset>`;
  assertEquals(stillListed(stored, [map]), stored.slice(0, 2));
  assertEquals(stillListed(stored, []), []);
});
