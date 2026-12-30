import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rootIndexingMeta } from "@/lib/seo/route-head";

describe("what the root head tells search engines", () => {
  it("asks for a real page to be indexed, and leaves its title to it", () => {
    expect(
      rootIndexingMeta([{ status: "success" }, { status: "success" }]),
    ).toEqual([{ name: "robots", content: "index, follow" }]);
  });

  it.each([
    ["no route answers", [{ status: "success", _notFound: true }]],
    ["a route says not found", [{ status: "success" }, { status: "notFound" }]],
  ])("keeps a missing page out of the index when %s", (_name, matches) => {
    const meta = rootIndexingMeta(matches);
    expect(meta).toContainEqual({ name: "robots", content: "noindex, follow" });
    expect(JSON.stringify(meta)).toMatch(/"title":"Page not found/);
  });

  it("is the only robots tag the root route sets", () => {
    const root = readFileSync("src/routes/__root.tsx", "utf8");
    expect(root).toContain("...rootIndexingMeta(matches)");
    expect(root).not.toMatch(/name: "robots"/);
  });
});
