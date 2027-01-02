import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * A route's head() owns the title, description, canonical address and share
 * tags, so the server's HTML has them. A page that wrote them again through
 * Helmet left two descriptions and two canonical links in the running page,
 * with other words: found in a browser on 31/12/2026 on the provider,
 * category and guide pages. Pages kept out of search engines may set them.
 */
const TAG =
  /<title\b|name=\{?["']description|rel=\{?["']canonical|property=\{?["']og:(?:title|description|url)/;
const BLOCK = /<Helmet\b[^>]*>[\s\S]*?<\/Helmet>/g;
/** React moves a tag written outside Helmet into the head as well. */
const outside = (source: string) =>
  source.replace(BLOCK, "").replace(/<svg\b[\s\S]*?<\/svg>/g, "");
const writesHeadTags = (source: string) =>
  [...(source.match(BLOCK) ?? []), outside(source)].some(
    (block) => TAG.test(block) && !/content="noindex/.test(block),
  );
const files = [
  "src/pages",
  "src/components",
  "src/layouts",
  "src/routes",
].flatMap((dir) =>
  (readdirSync(dir, { recursive: true }) as string[])
    .filter((name) => name.endsWith(".tsx") && !name.includes("__tests__"))
    .map((name) => `${dir}/${name}`),
);

describe("head tags", () => {
  it("are written once, by the route", () => {
    const twice = files.filter((file) =>
      writesHeadTags(readFileSync(file, "utf8")),
    );
    expect(files.length).toBeGreaterThan(200);
    expect(twice).toEqual([]);
  });

  it("knows them however they are written", () => {
    for (const block of [
      "<Helmet><title>{name}</title></Helmet>",
      "<Helmet defer={false}><title>{name}</title></Helmet>",
      '<Helmet><meta name={"description"} content={words} /></Helmet>',
      "<main><title>{name}</title></main>",
      '<><link rel="canonical" href={address} /></>',
    ])
      expect(writesHeadTags(block), block).toBe(true);
    for (const block of [
      '<Helmet><meta name="keywords" content="a" /></Helmet>',
      "<svg><title>A chart</title></svg>",
      '<Helmet><title>a</title><meta name="robots" content="noindex" /></Helmet>',
    ])
      expect(writesHeadTags(block), block).toBe(false);
  });
});
