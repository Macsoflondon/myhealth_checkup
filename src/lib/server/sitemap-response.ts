import {
  renderSitemap,
  sitemapEntries,
  type SitemapTest,
} from "@/lib/seo/sitemap";

/**
 * How many listed tests the answer was built from, add-ons included, though
 * their pages are left out. The health check compares it with the catalogue.
 */
export const SITEMAP_TESTS_HEADER = "x-mhc-sitemap-tests";

/**
 * Answers /sitemap.xml from the live catalogue.
 *
 * A sitemap without its test pages tells a search engine they are gone, so a
 * failed or empty read never produces one. The last full list this server
 * instance read is used instead, and without one the answer is 503: a search
 * engine keeps the copy it has and asks again.
 */
export function createSitemapResponder(
  readTests: () => Promise<SitemapTest[]>,
) {
  let lastFull: SitemapTest[] | undefined;
  return async (request: Request): Promise<Response> => {
    try {
      const tests = await readTests();
      if (tests.length === 0) throw new Error("the catalogue came back empty");
      lastFull = tests;
    } catch (error) {
      console.error("sitemap: the listed tests could not be read", error);
    }
    if (!lastFull)
      return new Response("The sitemap is not available at the moment.\n", {
        status: 503,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
          "retry-after": "600",
        },
      });
    const xml = renderSitemap(sitemapEntries(lastFull));
    return new Response(request.method === "HEAD" ? null : xml, {
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=3600",
        [SITEMAP_TESTS_HEADER]: String(lastFull.length),
      },
    });
  };
}
