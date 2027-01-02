import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isSitePage } from "@/lib/affiliate/site-pages";

describe("site pages", () => {
  const routes = readdirSync("src/routes", {
    recursive: true,
    encoding: "utf8",
  })
    .filter((file) => /\.tsx?$/.test(file))
    // A route with a literal dot in its address serves a file (the sitemap,
    // llms.txt), not a page a visitor can click from.
    .filter((file) => !/^(__root|api\b)|\[\.\]/.test(file))
    .map((file) =>
      file
        .replace(/\.tsx?$/, "")
        .split(/[./]/)
        .filter((part) => part !== "index")
        .map((part) => (part.startsWith("$") ? "sample-1" : part)),
    )
    .map((parts) => `/${parts.join("/")}`);

  it("reads the routes", () => {
    expect(routes.length).toBeGreaterThan(80);
  });

  it.each(routes)("%s is a page of the site", (path) => {
    expect(isSitePage(path)).toBe(true);
  });

  it("knows pages visitors have clicked from", () => {
    for (const path of [
      "/",
      "/popular-tests",
      "/provider/lola-health",
      "/provider/medical-diagnosis/tests/ogtt-0-60-120",
      "/test/general-health",
      "/tests/mens-health",
      "/wellness/",
    ])
      expect(isSitePage(path)).toBe(true);
  });

  it("refuses made-up addresses", () => {
    for (const path of [
      "/made-up",
      "/compare/a1",
      "/provider/x/tests/y/z",
      "/audit",
      "//",
      "/compare\n/x",
    ])
      expect(isSitePage(path)).toBe(false);
  });
});
