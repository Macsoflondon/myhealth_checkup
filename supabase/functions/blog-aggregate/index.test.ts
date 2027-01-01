// The daily blog run from its entry point, against made-up feeds and article
// pages in the shape of the live ones. Needs no network once imports are cached.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  fakeDatabase,
  type FakeRow,
  withFakeNetwork,
} from "../_shared/testing/fake-database.ts";

const handler = await captureHandler(() => import("./index.ts"));
const KEY = "test-only-key"; // set by withFakeNetwork
const LOLA = "https://lolahealth.com";
const LONDON = "https://londonhealthcompany.co.uk";
const sameHost = (a: string, b: string): boolean =>
  new URL(a).hostname === new URL(b).hostname;

const feed = (...entries: string[]) =>
  `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Blog</title>${entries.join("")}</feed>`;
const atomEntry = (url: string, title: string, published: string) =>
  `<entry><id>${url}</id><published>${published}</published>
  <link rel="alternate" type="text/html" href="${url}"/><title>${title}</title>
  <summary type="html"><![CDATA[<p>A summary the provider wrote itself, long enough to stand on its own here.</p>]]></summary>
  <content type="html"><![CDATA[<img src="https://cdn.shopify.com/s/a.jpg"/><p>Body</p>]]></content></entry>`;

/** A Lola article page. `date` is what its structured data states. */
const lolaPage = (
  title: string,
  o: { date?: string; meta?: string; image?: string; end?: string } = {},
) => `<html><head><title>${title} | Lola Health</title>
<meta property="og:title" content="${title}"/>
<meta property="og:description" content="What ${title} shows, in the words Lola Health wrote for its own article page."/>
<meta property="og:image" content="${o.image ?? `${LOLA}/brand/share-logo.png`}"/>
${o.meta ? `<meta property="article:published_time" content="${o.meta}"/>` : ""}
<script type="application/ld+json">${JSON.stringify({
  "@type": "BlogPosting",
  headline: title,
  ...(o.date ? { datePublished: o.date } : {}),
  dateModified: "2026-12-24T09:08:17.692Z",
})}${o.end ?? "</script>"}</head><body><h1>${title}</h1></body></html>`;

const sitemap = (...paths: string[]) =>
  `<urlset>${paths
    .map(
      (path) =>
        `<url><loc>${path.startsWith("http") ? path : LOLA + path}</loc><lastmod>2026-12-24T09:08:23.066Z</lastmod></url>`,
    )
    .join("")}</urlset>`;

async function run(
  pages: Record<string, string>,
  posts: FakeRow[] = [],
  authorization = `Bearer ${KEY}`,
  method = "POST",
) {
  const database = fakeDatabase({ provider_blog_posts: posts });
  const answer = database.answer.bind(database);
  database.answer = async (request) =>
    new URL(request.url).pathname.startsWith("/auth/v1/")
      ? new Response("{}", {
          status:
            request.headers.get("authorization") === "Bearer legacy-service"
              ? 200
              : 401,
        })
      : await answer(request);
  const asked: Array<{ url: string; at: number }> = [];
  const response = await withFakeNetwork(
    database,
    (request) => {
      asked.push({ url: request.url, at: Date.now() });
      const page = pages[request.url];
      if (page !== undefined) return new Response(page);
      if (new URL(request.url).pathname.endsWith("/biomarkers/"))
        return new Response("<p>No articles</p>");
      if (/\.atom$|\/feed$|sitemap(?:_index)?\.xml$/.test(request.url))
        return new Response(feed());
      return null;
    },
    () =>
      handler(
        new Request("https://test.local/blog-aggregate", {
          method,
          headers: { authorization },
          body: method === "POST" ? '{"source":"pg_cron"}' : undefined,
        }),
      ),
  );
  return {
    status: response.status,
    body: await response.json(),
    posts: database.tables["provider_blog_posts"] ?? [],
    writes: database.writes,
    callLog: database.tables["edge_function_logs"] ?? [],
    asked,
  };
}

Deno.test("reads Lola Health's articles from its sitemap", async () => {
  const at = (slug: string) => `${LOLA}/blogs/longevity/${slug}`;
  const held: FakeRow = {
    id: "held",
    provider_id: "lola-health",
    provider_name: "Lola Health",
    title: "Old title",
    excerpt: "Old",
    url: at("held"),
    image_url: "https://cdn.shopify.com/s/held.jpg",
    category: "Wellness",
    published_at: "2026-04-06",
    source_type: "atom",
    source_url: `${LOLA}/blogs/longevity.atom`,
    last_seen_at: "2026-12-07T04:00:00Z",
  };
  const { status, body, posts, asked } = await run(
    {
      [`${LOLA}/sitemap.xml`]: sitemap(
        "/blogs/longevity",
        "/products/vital-check",
        "/blogs/longevity/thyroid",
        "/blogs/longevity/held",
        "/blogs/longevity/undated",
        "/blogs/longevity/meta-only",
        "https://elsewhere.test/blogs/longevity/thyroid",
      ),
      [at("thyroid")]: lolaPage("Thyroid Blood Test", {
        date: "2026-04-06T05:57:18.000Z",
        end: "</script >",
      }),
      [at("held")]: lolaPage("Held", { date: "2026-04-06T05:57:18.000Z" }),
      [at("undated")]: lolaPage("Undated"),
      [at("meta-only")]: lolaPage("Cholesterol Guide", {
        meta: "2026-05-01T00:00:00Z",
        image: "/images/heart.jpg",
      }),
    },
    [held],
  );
  assertEquals(status, 200);
  const found = body.providers.find(
    (p: { providerId: string }) => p.providerId === "lola-health",
  );
  assertEquals(found, { providerId: "lola-health", found: 3 });
  const byUrl = new Map(posts.map((post) => [post["url"], post]));
  // The date is the article's own: never lastmod (24/12/2026), never today.
  const thyroid = byUrl.get(at("thyroid"));
  assertEquals(
    [
      thyroid?.["title"],
      thyroid?.["published_at"],
      thyroid?.["category"],
      thyroid?.["source_type"],
      thyroid?.["image_url"],
    ],
    ["Thyroid Blood Test", "2026-04-06", "Thyroid", "sitemap-og", null],
  );
  assertEquals(byUrl.get(at("meta-only"))?.["published_at"], "2026-05-01");
  assertEquals(
    byUrl.get(at("meta-only"))?.["image_url"],
    `${LOLA}/images/heart.jpg`,
  );
  // No stated date, no row.
  assertEquals(byUrl.has(at("undated")), false);
  assertEquals(posts.length, 3);
  // A stored picture survives a page that only shows the brand logo.
  const kept = byUrl.get(at("held"));
  assertEquals(
    [kept?.["title"], kept?.["image_url"]],
    ["Held", "https://cdn.shopify.com/s/held.jpg"],
  );
  assertEquals(String(kept?.["last_seen_at"]) > "2026-12-07T04:00:00Z", true);
  // Each of the three was read, so each says when.
  assertEquals(
    posts.map((post) => post["article_read_at"] === post["last_seen_at"]),
    [true, true, true],
  );

  // Each page asked for once, one at a time, 1.5 seconds apart.
  const lola = asked.filter(({ url }) => sameHost(url, LOLA));
  assertEquals(lola.length, 5);
  lola.slice(1).forEach(({ at: when }, i) => {
    assertEquals(when - (lola[i]?.at ?? 0) >= 1450, true);
  });
});

Deno.test("reads both of London Health Company's blogs", async () => {
  const url = `${LONDON}/blogs/health-medical-information/typical-liver-results`;
  const { status, body, posts } = await run({
    [`${LONDON}/blogs/health-medical-information.atom`]: feed(
      atomEntry(url, "Typical Liver Results", "2026-12-30T14:26:26+00:00"),
    ),
  });
  assertEquals(status, 200);
  assertEquals(body.totalUpserted, 1);
  assertEquals(
    posts.map((p) => [p["provider_id"], p["url"], p["published_at"]]),
    [["london-health-company", url, "2026-12-30"]],
  );
  assertEquals(posts[0]?.["image_url"], "https://cdn.shopify.com/s/a.jpg");
});

Deno.test("a sitemap that lists nothing changes nothing", async () => {
  const { body, posts } = await run({ [`${LOLA}/sitemap.xml`]: " " });
  assertEquals(posts, []);
  assertEquals(body.totalUpserted, 0);
});

Deno.test(
  "only a POST with the service role credential starts it",
  async () => {
    assertEquals((await run({}, [], `Bearer ${KEY}`, "GET")).status, 405);
    const { callLog: logged } = await run({}, [], `Bearer ${KEY}`);
    // Each call leaves its row, so the health check can judge the job by it.
    assertEquals(
      logged.map((row) => [row["function_name"], row["http_status"]]).at(-1),
      ["blog-aggregate", 200],
    );
    for (const wrong of ["", "Bearer wrong", KEY]) {
      const refused = await run({}, [], wrong);
      assertEquals(refused.status, 401);
      assertEquals([refused.asked.length, refused.writes.length], [0, 0]);
    }
    // pg_cron sends the older token, which the sign-in service confirms.
    assertEquals((await run({}, [], "Bearer legacy-service")).status, 200);
  },
);

Deno.test(
  "an article still listed is stamped, one no longer listed is not",
  async () => {
    const EDGE = "https://www.sportsbloodtests.co.uk/biomarkers/";
    const old = "2026-12-07T04:00:00Z";
    const held = (provider_id: string, url: string, o: FakeRow = {}) => ({
      id: url,
      provider_id,
      provider_name: provider_id,
      title: "Held article",
      excerpt: "A summary the provider wrote, long enough to stand on its own.",
      url,
      image_url: "https://cdn.shopify.com/s/held.jpg",
      category: "Wellness",
      published_at: "2026-04-06",
      source_type: "atom",
      source_url: null,
      last_seen_at: old,
      ...o,
    });
    const lola = (slug: string) => `${LOLA}/blogs/longevity/${slug}`;
    // 40 listed articles: more than one run reads, and no page answers.
    const slugs = Array.from({ length: 40 }, (_, i) => `listed-${i}`);
    const originalTimeout = globalThis.setTimeout;
    globalThis.setTimeout = ((run: () => void) =>
      originalTimeout(run, 0)) as typeof setTimeout;
    try {
      const { status, posts, asked } = await run(
        {
          [`${LOLA}/sitemap.xml`]: sitemap(
            ...slugs.map((slug) => `/blogs/longevity/${slug}`),
          ),
          [EDGE]: `<a href="${EDGE}ferritin/">Ferritin</a>`,
        },
        [
          ...slugs.map((slug) => held("lola-health", lola(slug))),
          held("lola-health", lola("knee-mri-scan-in-york")),
          held("sports-blood-tests", `${EDGE}ferritin/`),
          held("sports-blood-tests", `${EDGE}gone/`),
          // Recent and without a picture: the catch-up pass reads its page,
          // which does not make it listed.
          held("clinilabs", "https://www.clinilabs.co.uk/blogs/health-hub/x", {
            image_url: null,
            // Days from either end of "recent", so midnight changes nothing.
            published_at: new Date(Date.now() - 3 * 86_400_000)
              .toISOString()
              .slice(0, 10),
          }),
        ],
      );
      assertEquals(status, 200);
      const read = new Set(
        asked
          .map(({ url }) => url)
          .filter((url) => new URL(url).pathname.includes("/listed-")),
      );
      assertEquals(read.size, 30);
      const stale = posts.filter((post) => post["last_seen_at"] === old);
      assertEquals(
        stale.map((post) => post["url"]),
        [
          lola("knee-mri-scan-in-york"),
          `${EDGE}gone/`,
          "https://www.clinilabs.co.uk/blogs/health-hub/x",
        ],
      );
      // Nothing is deleted.
      assertEquals(posts.length, 44);
      // Listed is not read: no page answered, and the health check says so.
      assertEquals(
        posts.filter((post) => post["article_read_at"]),
        [],
      );
    } finally {
      globalThis.setTimeout = originalTimeout;
    }
  },
);

Deno.test(
  "an older article stays shown while the shop's sitemap lists it, though its feed holds 30",
  async () => {
    const SHOP = "https://goodbodyclinic.com";
    const old = "2026-12-01T04:00:00Z";
    const at = (slug: string) => `${SHOP}/blogs/goodbody-health-hub/${slug}`;
    const slugs = Array.from({ length: 60 }, (_, i) => `article-${i}`);
    const stored = (): FakeRow[] =>
      [...slugs, "taken-down"].map((slug) => ({
        id: slug,
        provider_id: "goodbody-clinic",
        provider_name: "Goodbody Clinic",
        title: slug,
        excerpt:
          "A summary the provider wrote, long enough to stand on its own.",
        url: at(slug),
        image_url: "https://cdn.shopify.com/s/held.jpg",
        category: "Wellness",
        published_at: "2026-04-06",
        source_type: "atom",
        source_url: null,
        last_seen_at: old,
      }));
    const newest = feed(
      ...slugs
        .slice(0, 30)
        .map((slug) => atomEntry(at(slug), slug, "2026-04-06T00:00:00Z")),
    );
    const part = `${SHOP}/sitemap_blogs_1.xml`;
    const pages = {
      [`${SHOP}/blogs/goodbody-health-hub.atom`]: newest,
      [`${SHOP}/sitemap.xml`]: `<sitemapindex><sitemap><loc>${SHOP}/sitemap_products_1.xml</loc></sitemap><sitemap><loc>${part}</loc></sitemap></sitemapindex>`,
      [part]: sitemap(...slugs.map(at)),
    };
    const stale = (posts: FakeRow[]) =>
      posts
        .filter((post) => post["last_seen_at"] === old)
        .map((post) => post["id"]);
    const originalTimeout = globalThis.setTimeout;
    globalThis.setTimeout = ((run: () => void) =>
      originalTimeout(run, 0)) as typeof setTimeout;
    try {
      const { posts, asked, body } = await run(pages, stored());
      // All 60 are listed. The one in neither list ages, and is not deleted.
      assertEquals(stale(posts), ["taken-down"]);
      assertEquals(posts.length, 61);
      const shop = asked.map(({ url }) => url).filter((u) => sameHost(u, SHOP));
      assertEquals(shop.sort(), Object.keys(pages).sort());
      assertEquals(
        body.providers.find(
          (p: { providerId: string }) => p.providerId === "goodbody-clinic",
        ),
        { providerId: "goodbody-clinic", found: 30 },
      );
      // A sitemap that cannot be read leaves the feed's 30 stamped.
      const { [part]: _part, ...without } = pages;
      const unread = await run(without, stored());
      assertEquals(stale(unread.posts).length, 31);
    } finally {
      globalThis.setTimeout = originalTimeout;
    }
  },
);

Deno.test(
  "the catch-up pass reads recent articles without a picture, and no older one",
  async () => {
    const day = (ago: number) =>
      new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
    const at = (slug: string) =>
      `https://goodbodyclinic.com/blogs/news/${slug}`;
    const post = (slug: string, ago: number): FakeRow => ({
      id: slug,
      provider_id: "goodbody-clinic",
      provider_name: "Goodbody Clinic",
      title: slug,
      excerpt:
        "A summary the provider wrote itself, long enough to stand alone.",
      url: at(slug),
      image_url: null,
      category: "Wellness",
      published_at: day(ago),
      source_type: "atom",
      source_url: "https://goodbodyclinic.com/blogs/news.atom",
    });
    const page =
      '<meta property="og:image" content="https://cdn.shopify.com/s/hero.jpg">';
    const { posts, asked } = await run(
      { [at("recent")]: page, [at("old")]: page },
      [post("recent", 5), post("old", 90)],
    );
    const picture = (slug: string) =>
      posts.find((row) => row["url"] === at(slug))?.["image_url"];
    assertEquals(
      [picture("recent"), picture("old")],
      ["https://cdn.shopify.com/s/hero.jpg", null],
    );
    assertEquals(
      asked.some(({ url }) => url === at("old")),
      false,
    );
  },
);
