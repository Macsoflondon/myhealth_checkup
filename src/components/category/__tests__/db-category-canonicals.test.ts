import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Pages built on DbCategoryPage pass a canonicalUrl that feeds the page's
 * CollectionPage structured data and its subcategory links. It must name
 * the address the page renders at, the one its route head declares.
 * /tests/heart once named /heart-health, an address with no page.
 */
const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), "utf8");

const pages = readdirSync(join(root, "src/pages"))
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => ({
    name: file.replace(/\.tsx$/, ""),
    source: read(`src/pages/${file}`),
  }))
  .filter((page) => page.source.includes("<DbCategoryPage"));

const routeFiles = readdirSync(join(root, "src/routes"))
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => read(`src/routes/${file}`));

describe("DbCategoryPage canonical addresses", () => {
  it("finds the category pages", () => {
    expect(pages.length).toBeGreaterThanOrEqual(10);
  });

  it.each(pages.map((page) => [page.name, page.source] as const))(
    "%s names the address its route renders and declares",
    (name, source) => {
      const canonical = source.match(/canonicalUrl="([^"]+)"/)?.[1];
      expect(canonical, "canonicalUrl prop").toBeDefined();
      const pathname = new URL(canonical!).pathname;

      const routes = routeFiles.filter((route) =>
        route.includes(`import("@/pages/${name}")`),
      );
      expect(routes.length, "route files rendering the page").toBeGreaterThan(
        0,
      );
      for (const route of routes) {
        expect(route.match(/createFileRoute\("([^"]+)"\)/)?.[1]).toBe(pathname);
        expect(route.match(/\bpath: "([^"]+)"/)?.[1]).toBe(pathname);
      }
    },
  );
});
