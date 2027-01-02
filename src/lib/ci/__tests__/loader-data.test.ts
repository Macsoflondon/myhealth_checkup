import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * A query result returned from a route's loader is written into the page
 * twice: as the loader's data and again from the query cache. Six guide
 * pages and the blog did so, and /test/general-health weighed 2.1 MB. A
 * loader waits for its query and returns nothing.
 */
const READ = String.raw`queryClient\s*\.\s*(?:ensure(?:Infinite)?QueryData|fetch(?:Infinite)?Query)\(`;
/** Returned at once, or inside an object, a list or Promise.all. */
const AT_ONCE = new RegExp(
  String.raw`(?:return|=>)\s+(?!\{\s*\n)[^;]*?${READ}`,
);
/** Kept in a variable that is then returned, alone or in an object. */
const returnsQuery = (code: string): boolean =>
  AT_ONCE.test(code) ||
  [
    ...code.matchAll(
      new RegExp(String.raw`const\s+(\w+)\s*=\s*await\s+[\w.]*${READ}`, "g"),
    ),
  ].some(([, name]) =>
    new RegExp(
      String.raw`return\s+(?:${name}\s*;|[{[](?:[^;]*?(?:[,:]|\.\.\.))?\s*${name}\s*[,}\]])`,
    ).test(code),
  );

describe("route loaders", () => {
  it("never return a query's result", () => {
    const routes = readdirSync("src/routes").filter((file) =>
      file.endsWith(".tsx"),
    );
    expect(routes.length).toBeGreaterThan(100);
    expect(
      routes.filter((file) =>
        returnsQuery(readFileSync(`src/routes/${file}`, "utf8")),
      ),
    ).toEqual([]);
  });

  it("the check sees both ways of returning one", () => {
    for (const code of [
      "return context.queryClient.ensureQueryData(query);",
      "loader: ({ context }) =>\n    context.queryClient.ensureQueryData(query),",
      "return await queryClient.fetchQuery(query)",
      "return { rows: await context.queryClient.ensureQueryData(query) };",
      "return Promise.all([context.queryClient.ensureQueryData(query)]);",
      "const rows = await context.queryClient.ensureQueryData(q);\nreturn rows;",
      "const rows = await context.queryClient.ensureQueryData(q);\nreturn { rows };",
    ])
      expect(returnsQuery(code), code).toBe(true);
    for (const code of [
      "loader: async ({ context }) => {\n await context.queryClient.ensureQueryData(query);\n}",
      // A few words worked out from the rows are not the rows.
      "const hub = await context.queryClient.ensureQueryData(q);\nreturn { faqs: faqs(hub) };",
    ])
      expect(returnsQuery(code), code).toBe(false);
  });
});
