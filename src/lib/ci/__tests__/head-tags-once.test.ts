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
  /<title>|name="description"|rel="canonical"|property="og:(?:title|description|url)"/;
const files = ["src/pages", "src/components"].flatMap((dir) =>
  (readdirSync(dir, { recursive: true }) as string[])
    .filter((name) => name.endsWith(".tsx") && !name.includes("__tests__"))
    .map((name) => `${dir}/${name}`),
);

describe("head tags", () => {
  it("are written once, by the route", () => {
    const twice = files.filter((file) => {
      const blocks =
        readFileSync(file, "utf8").match(/<Helmet>[\s\S]*?<\/Helmet>/g) ?? [];
      return blocks.some(
        (block) => TAG.test(block) && !/content="noindex/.test(block),
      );
    });
    expect(files.length).toBeGreaterThan(200);
    expect(twice).toEqual([]);
  });
});
