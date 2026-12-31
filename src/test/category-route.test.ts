import { readFileSync } from "node:fs";
import { isRedirect } from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { prefetch } = vi.hoisted(() => ({ prefetch: vi.fn() }));
vi.mock("@/services/public-listing-prefetch", () => ({
  prefetchPublicListing: prefetch,
  listingSubcategory: () => null,
}));

import { Route } from "@/routes/tests.$category";
import { getCategoryContent } from "@/data/categoryContent";
import { categoryCanonicalPath } from "@/lib/internal-links";

const options = Route.options as unknown as {
  loader: (input: object) => Promise<{ slug: string; canonicalPath: string }>;
  head: (input: object) => { scripts: { children: string }[] };
};
const load = (category: string) =>
  options.loader({
    context: { queryClient: {} },
    deps: { subcategory: null },
    location: { pathname: `/tests/${category}` },
    params: { category },
  });
const landsOn = async (category: string) => {
  try {
    return (await load(category)).canonicalPath;
  } catch (thrown) {
    if (!isRedirect(thrown)) throw thrown;
    expect(thrown.options).toMatchObject({ statusCode: 301, search: true });
    return `301 ${thrown.options.to}`;
  }
};

beforeEach(() => prefetch.mockReset());

describe("one address for each category", () => {
  it.each([
    ["heart-health", "/tests/heart"],
    ["cardiac", "/tests/heart"],
    ["men", "/tests/mens-health"],
    ["women", "/tests/womens-health"],
    ["THYROID", "/tests/thyroid"],
    ["cancer-screening", "/tests/cancer"],
    ["fertility", "/fertility-tests"],
  ])("moves /tests/%s to %s and reads nothing first", async (alias, path) => {
    expect(await landsOn(alias)).toBe(`301 ${path}`);
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("renders a category at its own address, and never moves twice", async () => {
    expect(await landsOn("thyroid")).toBe("/tests/thyroid");
    const slugs = [
      ...readFileSync("src/data/categoryContent.ts", "utf8").matchAll(
        /^ {4}slug: "([a-z-]+)"/gm,
      ),
    ].map((match) => match[1]!);
    expect(slugs.length).toBeGreaterThan(8);
    for (const slug of slugs) {
      const path = categoryCanonicalPath(getCategoryContent(slug)!.slug);
      if (path.startsWith("/tests/"))
        expect(await landsOn(path.slice("/tests/".length))).toBe(path);
    }
  });

  it("answers 404 for a slug that names no category", async () => {
    await expect(load("no-such-thing")).rejects.toMatchObject({
      isNotFound: true,
    });
  });

  it("describes the page as a collection, like the pages with their own route", async () => {
    const head = options.head({ loaderData: await load("thyroid") });
    const types = head.scripts.map((s) => JSON.parse(s.children)["@type"]);
    expect(types).toContain("CollectionPage");
    expect(types).toContain("BreadcrumbList");
  });
});
