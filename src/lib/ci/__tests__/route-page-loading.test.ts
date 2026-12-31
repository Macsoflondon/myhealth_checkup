import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * A route imports its page plainly. The router puts a route's component in a
 * file of its own and waits for that file before React takes over the
 * server's page. A `lazy()` inside that file is a second load it does not wait
 * for: until 31/12/2026, 78 routes showed the page, then "Loading…" alone,
 * then the page again. The page-level check is in tests/e2e/render-smoke.spec.ts.
 */
const PAGE_LOADED_TWICE = /\blazy(?:WithRetry)?\s*[<(]/;

describe("route pages", () => {
  const routes = (
    readdirSync("src/routes", { recursive: true }) as string[]
  ).filter((file) => file.endsWith(".tsx") && file !== "__root.tsx");

  it("are imported plainly, never through lazy()", () => {
    expect(routes.length).toBeGreaterThan(100);
    expect(
      routes.filter((file) =>
        PAGE_LOADED_TWICE.test(readFileSync(`src/routes/${file}`, "utf8")),
      ),
    ).toEqual([]);
  });

  it("the check sees both names", () => {
    expect(PAGE_LOADED_TWICE.test('lazy(() => import("@/pages/A"))')).toBe(
      true,
    );
    expect(PAGE_LOADED_TWICE.test("lazyWithRetry(() => x)")).toBe(true);
    expect(PAGE_LOADED_TWICE.test("React.lazy<Page>(() => x)")).toBe(true);
  });
});
