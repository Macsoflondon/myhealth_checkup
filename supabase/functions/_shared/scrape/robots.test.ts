import { assertEquals } from "jsr:@std/assert@1.0.19";
import { pageReader } from "./page-fetch.ts";
import { robotsAllow, robotsRules } from "./robots.ts";
import { ROBOTS_REFUSED, unreadReason } from "./run-outcome.ts";
import { SYNC_USER_AGENT } from "./user-agent.ts";

const open = (text: string, path: string) =>
  robotsAllow(robotsRules(text, SYNC_USER_AGENT), `https://shop.test${path}`);

Deno.test("the longest rule wins, an Allow wins a tie, * and $ work", () => {
  // From the Shopify stores' files, read on 31/12/2026.
  const shop = `User-agent: *
Disallow: /cart
Disallow: /collections/*sort_by*
Disallow: /products/*-[a-f0-9]-remote
Allow: /products/
Disallow: /recommendations/products
Disallow: /*.pdf$`;
  for (const [path, expected] of [
    ["/products.json?limit=250&page=1", true],
    ["/products/ferritin", true],
    ["/recommendations/products?id=1", false],
    ["/collections/all?sort_by=price", false],
    ["/collections/all", true],
    ["/files/a.pdf", false],
    ["/files/a.pdf?x=1", true],
    ["/cart", false],
  ] as const)
    assertEquals(open(shop, path), expected, path);
  assertEquals(open("User-agent: *\nDisallow: /a\nAllow: /a", "/a"), true);
  assertEquals(open("User-agent: *\nDisallow: /*a*a*b$", "/xaxaxb"), false);
  assertEquals(open("User-agent: *\nDisallow: /*a*a*b$", "/ab"), true);
});

Deno.test(
  "our own group comes before *, and other readers' rules are theirs",
  () => {
    const text = `User-agent: rogerbot
User-agent: otherbot
Disallow: /

User-agent: *
Disallow:
Disallow: /admin # not ours

User-agent: MyHealthCheckup-Comparison-Bot
Disallow: /exam/`;
    assertEquals([open(text, "/exam/a"), open(text, "/admin")], [false, true]);
    const without = text.slice(0, text.indexOf("User-agent: MyHealth"));
    assertEquals(
      [open(without, "/exam/a"), open(without, "/admin")],
      [true, false],
    );
    assertEquals(open("Disallow: /", "/a"), true);
    assertEquals(open("", "/a"), true);
  },
);

Deno.test(
  "a reader asks for robots.txt once, and an unreadable one stops nothing",
  async () => {
    const original = globalThis.fetch;
    const asked: string[] = [];
    let robots: () => Response = () =>
      new Response("User-agent: *\nDisallow: /closed");
    globalThis.fetch = (input, init) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      asked.push(pathname);
      assertEquals(request.headers.get("user-agent"), SYNC_USER_AGENT);
      return Promise.resolve().then(() =>
        pathname === "/robots.txt" ? robots() : new Response("page"),
      );
    };
    try {
      const read = pageReader(SYNC_USER_AGENT);
      assertEquals((await read("https://shop.test/a")).text, "page");
      const closed = await read("https://shop.test/closed/b");
      assertEquals([closed.status, closed.text], [ROBOTS_REFUSED, ""]);
      assertEquals(
        unreadReason(closed.status),
        "the provider's robots.txt asks automated readers not to open it",
      );
      assertEquals(asked, ["/robots.txt", "/a"]);
      for (const answer of [
        () => new Response("down", { status: 503 }),
        (): Response => {
          throw new TypeError("no route");
        },
      ]) {
        robots = answer;
        assertEquals(
          (await pageReader(SYNC_USER_AGENT)("https://shop.test/closed/b"))
            .status,
          200,
        );
      }
    } finally {
      globalThis.fetch = original;
    }
  },
);
