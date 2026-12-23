import { describe, expect, it } from "vitest";
import {
  buildRelatedLinks,
  categoryCanonicalPath,
  categoryPath,
  getCategoryLink,
  getCompareLinks,
  getProviderLinks,
  getRelatedCategoryLinks,
  LINKABLE_CATEGORY_SLUGS,
  resolveCategorySlug,
} from "./internal-links";

describe("internal-links", () => {
  it("returns sibling categories without linking to itself", () => {
    const links = getRelatedCategoryLinks("thyroid");
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((l) => l.to !== "/tests/thyroid")).toBe(true);
    expect(links.every((l) => l.to.startsWith("/tests/"))).toBe(true);
  });

  it("links each category at the address the sitemap lists", () => {
    expect(categoryPath("heart-health")).toBe("/tests/heart");
    expect(categoryPath("cancer-screening")).toBe("/tests/cancer");
    expect(categoryPath("fertility")).toBe("/fertility-tests");
    expect(categoryPath("thyroid")).toBe("/tests/thyroid");
    expect(getCategoryLink("heart-health")?.to).toBe("/tests/heart");
    expect(getCategoryLink("liver-kidney")).toBeNull();
    const targets = LINKABLE_CATEGORY_SLUGS.flatMap((slug) =>
      getRelatedCategoryLinks(slug, 10).map((l) => l.to),
    );
    expect(targets).not.toContain("/tests/heart-health");
    expect(targets).not.toContain("/tests/cancer-screening");
    expect(targets).not.toContain("/tests/fertility");
  });

  it("gives a category's content one canonical address wherever it renders", () => {
    // /tests/heart-health and /tests/cardiac render the heart content, and
    // their page metadata must name /tests/heart, as the route head does.
    expect(categoryCanonicalPath("heart-health")).toBe("/tests/heart");
    expect(categoryCanonicalPath("cancer-screening")).toBe("/tests/cancer");
    expect(categoryCanonicalPath("fertility")).toBe("/fertility-tests");
    expect(categoryCanonicalPath("thyroid")).toBe("/tests/thyroid");
    // A category outside the linkable set keeps its own address.
    expect(categoryCanonicalPath("not-a-linkable-category")).toBe(
      "/tests/not-a-linkable-category",
    );
  });

  it("excludes the current provider from provider links", () => {
    const links = getProviderLinks("goodbody");
    expect(links.some((l) => l.to === "/provider/goodbody-clinic")).toBe(false);
    expect(links.some((l) => l.to === "/provider/medichecks")).toBe(true);
  });

  it("builds de-duplicated comparison links for a category", () => {
    const links = getCompareLinks("diabetes");
    const targets = links.map((l) => l.to);
    expect(new Set(targets).size).toBe(targets.length);
    expect(targets[0]).toBe("/compare?category=diabetes");
    expect(targets[1]).toBe("/tests/blood-tests");
  });

  it("links to the blood tests hub without a category too", () => {
    expect(getCompareLinks(null).map((l) => l.to)).toContain(
      "/tests/blood-tests",
    );
  });

  it("maps provider category wording onto canonical slugs", () => {
    expect(resolveCategorySlug("Hormone Tests")).toBe("hormones");
    expect(resolveCategorySlug("Cancer Screening")).toBe("cancer-screening");
    expect(resolveCategorySlug(null)).toBeNull();
    expect(resolveCategorySlug("Something Unrelated")).toBeNull();
  });

  it("groups links for a test detail page", () => {
    const groups = buildRelatedLinks({
      categorySlug: "hormones",
      providerId: "medichecks",
    });
    expect(groups.map((g) => g.title)).toEqual([
      "Related test categories",
      "Compare side by side",
      "Other accredited providers",
    ]);
  });
});
