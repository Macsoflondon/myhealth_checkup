import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { moreNavigationItems, primaryNavigationItems } from "./NavigationItems";
import { SUBCATEGORY_MAP } from "@/config/subcategoryMap";
import {
  SLUG_TO_CANONICAL_CATEGORIES,
  SLUG_TO_NAME_FILTER,
} from "@/constants/categories";

/**
 * A menu link that names a subcategory opens a page filtered to it. The page
 * ignores a name it does not know and shows every test, so a mistyped name
 * fails without a sign. The route itself is checked by
 * src/lib/ci/__tests__/internal-links-resolve.test.ts.
 */
const PAGE_KEY: Record<string, string> = {
  "/wellness": "wellness",
  "/tests/womens-health": "womens-health",
  "/tests/mens-health": "mens-health",
  "/sports-performance": "sports-performance",
  "/fertility-tests": "fertility",
  "/at-home-tests": "at-home",
  "/tests/cancer": "cancer-screening",
};

const paths = [
  ...primaryNavigationItems.flatMap((item) => [
    item.path,
    ...(item.dropdownItems ?? []).map((sub) => sub.path),
  ]),
  ...moreNavigationItems.map((item) => item.path),
];

describe("navigation links", () => {
  it("name only subcategories their page knows", () => {
    const filtered = paths.filter((path) => path.includes("subcategory="));
    expect(filtered.length).toBeGreaterThan(30);
    const unknown = filtered.filter((path) => {
      const [route, query] = path.split("?");
      const slug = new URLSearchParams(query).get("subcategory");
      const known = SUBCATEGORY_MAP[PAGE_KEY[route!] ?? ""] ?? [];
      return !known.some((sub) => sub.slug === slug);
    });
    expect(unknown).toEqual([]);
  });

  it("every compare link in the site names a category the compare page knows", () => {
    const known = new Set([
      ...Object.keys(SLUG_TO_CANONICAL_CATEGORIES),
      ...Object.keys(SLUG_TO_NAME_FILTER),
    ]);
    const named = sourceFiles(join(process.cwd(), "src")).flatMap((path) =>
      [
        ...readFileSync(path, "utf8").matchAll(
          /\/compare\?category=([a-z0-9-]+)/g,
        ),
      ].map((match) => match[1]!),
    );
    expect(named.length).toBeGreaterThan(0);
    expect([...new Set(named)].filter((slug) => !known.has(slug))).toEqual([]);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)
      ? [path]
      : [];
  });
}
