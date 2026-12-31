import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  PRIVATE_PREFIXES,
  readAllTests,
  renderSitemap,
  sitemapEntries,
  type SitemapTest,
} from "@/lib/seo/sitemap";
import {
  createSitemapResponder,
  SITEMAP_TESTS_HEADER,
} from "@/lib/server/sitemap-response";

const catalogue = (count: number): SitemapTest[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `test-${index}`,
    provider_id: index % 2 ? "randox" : "lola-health",
  }));
const get = (method = "GET") =>
  new Request("https://myhealthcheckup.co.uk/sitemap.xml", { method });
const quietly = async <T>(run: () => Promise<T>): Promise<T> => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    return await run();
  } finally {
    spy.mockRestore();
  }
};

describe("the list of addresses", () => {
  it("holds every test, each provider once, and no address twice", () => {
    const paths = sitemapEntries([...catalogue(4), ...catalogue(2)]).map(
      (entry) => entry.path,
    );
    expect(paths.filter((path) => path.includes("/tests/test-"))).toHaveLength(
      4,
    );
    expect(paths).toContain("/provider/randox");
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("leaves out an add-on, whose page asks not to be indexed", () => {
    const paths = sitemapEntries([
      { id: "a", provider_id: "lola-health", is_addon: true },
      { id: "b", provider_id: "lola-health", is_addon: false },
      { id: "c", provider_id: "lola-health", is_addon: null },
    ]).map((entry) => entry.path);
    expect(paths).toContain("/provider/lola-health");
    expect(paths.filter((path) => path.includes("/tests/"))).not.toContain(
      "/provider/lola-health/tests/a",
    );
    expect(paths).toContain("/provider/lola-health/tests/b");
    expect(paths).toContain("/provider/lola-health/tests/c");
    // Both readers must ask for the flag.
    for (const file of [
      "src/routes/sitemap[.]xml.ts",
      "scripts/generate-sitemap.ts",
    ])
      expect(readFileSync(file, "utf8")).toMatch(
        /select(\(|=\$\{)SITEMAP_TEST_COLUMNS/,
      );
  });

  it("gives a test page no date: the catalogue's dates move on every sync", () => {
    const test = sitemapEntries(catalogue(1)).find((entry) =>
      entry.path.endsWith("/test-0"),
    );
    expect(test).toBeDefined();
    expect(test).not.toHaveProperty("lastmod");
  });

  it("skips a row with no id or provider, and escapes what it writes", () => {
    const xml = renderSitemap(
      sitemapEntries([
        { id: null, provider_id: "randox" },
        { id: "a", provider_id: null },
        { id: "a&b<c", provider_id: "odd name" },
      ]),
    );
    expect(xml).not.toContain("null");
    expect(xml).toContain("/provider/odd%20name/tests/a%26b%3Cc</loc>");
  });

  it("reads past the 1,000 rows one request may return", async () => {
    const rows = catalogue(2300);
    const asked: number[] = [];
    const tests = await readAllTests(async (from, to) => {
      asked.push(from);
      return rows.slice(from, Math.min(to + 1, from + 1000));
    });
    expect(tests).toHaveLength(2300);
    expect(asked).toEqual([0, 1000, 2000]);
  });

  it("lists the gap detector, a public page that asks to be indexed", () => {
    expect(sitemapEntries([]).map((entry) => entry.path)).toContain(
      "/hidden-gap-detector",
    );
  });
});

describe("the served sitemap", () => {
  it("is never a public file, which the host would serve in its place", () => {
    expect(existsSync("public/sitemap.xml")).toBe(false);
    expect(existsSync("src/routes/sitemap[.]xml.ts")).toBe(true);
  });

  it("answers the full list", async () => {
    const response = await createSitemapResponder(async () => catalogue(3))(
      get(),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/xml");
    expect(response.headers.get(SITEMAP_TESTS_HEADER)).toBe("3");
    expect(await response.text()).toContain("/provider/randox/tests/test-1");
  });

  it("answers 503, never a short list, when the tests cannot be read", async () => {
    for (const read of [
      async () => Promise.reject(new Error("database down")),
      async () => [],
    ]) {
      const response = await quietly(() => createSitemapResponder(read)(get()));
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).not.toContain("<loc>");
    }
  });

  it("keeps the last full list through an outage", async () => {
    let up = true;
    const respond = createSitemapResponder(async () => {
      if (!up) throw new Error("database down");
      return catalogue(3);
    });
    await respond(get());
    up = false;
    const response = await quietly(() => respond(get()));
    expect(response.status).toBe(200);
    expect(response.headers.get(SITEMAP_TESTS_HEADER)).toBe("3");
  });

  it("answers HEAD with the headers only", async () => {
    const response = await createSitemapResponder(async () => catalogue(3))(
      get("HEAD"),
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
  });
});

describe("robots.txt", () => {
  const groups = readFileSync("public/robots.txt", "utf8")
    .split(/\n(?=User-agent: .*\n(?!User-agent))/)
    .map((group) =>
      [...group.matchAll(/^Disallow: (.+)$/gm)].map((match) =>
        match[1]!.replace(/\/$/, ""),
      ),
    )
    .filter((paths) => paths.length > 0);
  const routes = readdirSync("src/routes").map((file) =>
    file.replaceAll("[.]", "\u0000").split(".")[0]!.replaceAll("\u0000", "."),
  );

  it("closes the same paths to every group as the sitemap leaves out", () => {
    // Crawlers cannot find /.lovable, so robots.txt does not name it.
    const closed = PRIVATE_PREFIXES.filter((path) => path !== "/.lovable");
    expect(groups).toHaveLength(5);
    for (const paths of groups)
      expect([...paths].sort()).toEqual([...closed].sort());
  });

  it("names only paths that have a route", () => {
    for (const path of PRIVATE_PREFIXES)
      expect(
        routes.some((route) => `/${route}` === path) ||
          routes.some((route) => `/${route}`.startsWith(`${path}.`)) ||
          routes.includes(path.slice(1)),
        path,
      ).toBe(true);
  });
});
