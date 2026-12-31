import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { viewCategory } from "@/constants/categories";
import { CATEGORY_LABELS, categoryLabel } from "@/lib/category-label";

/** The slug and label pairs of `category_pages`, from the migrations. */
const pages = readdirSync("supabase/migrations")
  .map((file) => readFileSync(join("supabase/migrations", file), "utf8"))
  .flatMap((sql) => [
    ...sql.matchAll(
      /insert into public\.category_pages \(slug, label, page_path\) values([\s\S]*?)on conflict/g,
    ),
  ])
  .flatMap((block) => [
    ...(block[1] ?? "").matchAll(/\('([^']+)',\s*'((?:[^']|'')+)'/g),
  ])
  .map((row) => [row[1]!, row[2]!.replace(/''/g, "'")] as const);

describe("categoryLabel", () => {
  it("holds the database's 17 labels and no other", () => {
    expect(pages).toHaveLength(17);
    expect(CATEGORY_LABELS).toEqual(Object.fromEntries(pages));
  });

  it.each(pages)("words %s as %s on every surface", (slug, label) => {
    // provider_tests.category, provider_tests.canonical_category and the
    // view's category_primary all name the same page.
    expect(categoryLabel(label)).toBe(label);
    expect(categoryLabel(slug)).toBe(label);
    expect(categoryLabel(viewCategory(slug))).toBe(label);
  });

  it("gives nothing a label by default", () => {
    for (const value of [null, undefined, "", "  ", "unknown-slug", "all"])
      expect(categoryLabel(value)).toBeNull();
  });
});
