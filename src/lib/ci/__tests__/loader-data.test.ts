import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * A query result returned from a route's loader is written into the page
 * twice: as the loader's data and again from the query cache. Six guide
 * pages and the blog did so, and /test/general-health weighed 2.1 MB. A
 * loader waits for its query and returns nothing.
 */
const RETURNED_QUERY =
  /(?:return|=>)\s+(?:await\s+)?[\w.]*queryClient\s*\.\s*(?:ensure(?:Infinite)?QueryData|fetch(?:Infinite)?Query)\(/;

describe("route loaders", () => {
  it("never return a query's result", () => {
    const routes = readdirSync("src/routes").filter((file) =>
      file.endsWith(".tsx"),
    );
    expect(routes.length).toBeGreaterThan(100);
    expect(
      routes.filter((file) =>
        RETURNED_QUERY.test(readFileSync(`src/routes/${file}`, "utf8")),
      ),
    ).toEqual([]);
  });

  it("the check sees both ways of returning one", () => {
    for (const code of [
      "return context.queryClient.ensureQueryData(query);",
      "loader: ({ context }) =>\n    context.queryClient.ensureQueryData(query),",
      "return await queryClient.fetchQuery(query)",
    ])
      expect(RETURNED_QUERY.test(code), code).toBe(true);
    expect(
      RETURNED_QUERY.test("await context.queryClient.ensureQueryData(query);"),
    ).toBe(false);
  });
});
