// Each parser against a complete copy of the provider's page, saved on
// 02/01/2027 with the reader's own user agent (fixtures/*.html.gz).
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.19";
import { PROVIDER_PAGES, readStatedRating } from "./provider-pages.ts";
import { robotsAllow } from "./robots.ts";

async function savedPage(providerId: string): Promise<string> {
  const file = await Deno.open(
    new URL(`./fixtures/${providerId}-2027-01-02.html.gz`, import.meta.url),
  );
  return await new Response(
    file.readable.pipeThrough(new DecompressionStream("gzip")),
  ).text();
}

const read = (id: string, html: string) =>
  readStatedRating(html, PROVIDER_PAGES[id]!);

/** The page with one thing changed; fails when there was nothing to change. */
function changed(html: string, from: string | RegExp, to: string): string {
  const result = html.replaceAll(
    typeof from === "string" ? from : new RegExp(from.source, "g"),
    to,
  );
  assertEquals(result === html, false, `"${from}" is not on the page`);
  return result;
}

const PAGES: Array<{
  id: string;
  platform: string;
  rating: number;
  count: number | null;
  /** Each leaves a page that must not give a score. */
  broken: Record<string, [string | RegExp, string]>;
}> = [
  {
    id: "lola-health",
    platform: "trustpilot",
    rating: 4.5,
    count: null,
    broken: {
      "another platform": ["uk.trustpilot.com/review", "www.feefo.com/reviews"],
      "score removed": ["Rated Excellent · 4.5 out of 5", "Read our reviews"],
      "out of range": ["· 4.5 out of 5", "· 7.5 out of 5"],
    },
  },
  {
    id: "goodbody-clinic",
    platform: "trustpilot",
    rating: 4.8,
    count: null,
    broken: {
      "another platform": ["</svg>Trustpilot</span>", "</svg>Feefo</span>"],
      "score removed": ["</strong>&nbsp;4.8", "</strong>"],
      "out of range": ["</strong>&nbsp;4.8", "</strong>&nbsp;0.8"],
    },
  },
  {
    id: "medichecks",
    platform: "feefo",
    rating: 4.7,
    count: null,
    broken: {
      "another platform": ["Feefo 4.7/5", "Trustpilot 4.7/5"],
      "score removed": ["Feefo 4.7/5", "Feefo reviews"],
      "another scale": ["Feefo 4.7/5", "Feefo 4.7/50"],
      "out of range": ["Feefo 4.7/5", "Feefo 9.4/5"],
    },
  },
  {
    id: "clinilabs",
    platform: "google",
    rating: 4.9,
    count: 383,
    broken: {
      "another platform": ["Google rating", "Trustpilot rating"],
      "score removed": ['data-count="4.9">4.9<', ">Loved<"],
      "out of range": ['data-count="4.9">4.9<', ">5.9<"],
    },
  },
];

Deno.test("exactly the four providers that state a score are read", () => {
  assertEquals(
    Object.keys(PROVIDER_PAGES).sort(),
    PAGES.map((page) => page.id).sort(),
  );
  for (const { url } of Object.values(PROVIDER_PAGES))
    assertEquals(/trustpilot|feefo|google/.test(url), false, url);
});

for (const { id, platform, rating, count, broken } of PAGES) {
  Deno.test(
    `${id}: the saved page gives ${rating} on ${platform}`,
    async () => {
      assertEquals(PROVIDER_PAGES[id]!.platform, platform);
      assertEquals(read(id, await savedPage(id)), { ok: true, rating, count });
    },
  );
  for (const [change, [from, to]] of Object.entries(broken))
    Deno.test(`${id}: a changed page (${change}) gives no score`, async () => {
      const html = changed(await savedPage(id), from, to);
      assertEquals(read(id, html).ok, false);
    });
  Deno.test(`${id}: an empty page gives no score`, () =>
    assertEquals(read(id, "<html><body></body></html>").ok, false),
  );
}

Deno.test("a number of reviews is stored only when it is stated", async () => {
  const page = await savedPage("clinilabs");
  const without = changed(page, "from 383 reviews", "on our clinic");
  assertEquals(read("clinilabs", without), {
    ok: true,
    rating: 4.9,
    count: null,
  });
  const larger = changed(page, "from 383 reviews", "from 1,383 reviews");
  assertEquals(read("clinilabs", larger), {
    ok: true,
    rating: 4.9,
    count: 1383,
  });
});

Deno.test("two different scores for the platform give none", () => {
  const result = read("medichecks", "<p>Feefo 4.7/5</p><p>Feefo 4.2/5</p>");
  assertStringIncludes(result.ok ? "" : result.reason, "more than one Feefo");
});

Deno.test("a score in a comment or a script is not read", () => {
  for (const html of [
    "<!-- Feefo 4.7/5 -->",
    "<script>var t = 'Feefo 4.7/5'</script>",
  ])
    assertEquals(read("medichecks", html).ok, false);
  const link =
    '<a href="https://uk.trustpilot.com/review/lolahealth.co">Rated Excellent · 4.5 out of 5</a>';
  assertEquals(read("lola-health", link).ok, true);
  assertEquals(read("lola-health", `<!-- ${link} -->`).ok, false);
});

Deno.test("robots.txt: our own group, then *, longest rule first", () => {
  const agent = "YourHealthCheckupBot";
  const all = "User-agent: *\nDisallow: /";
  assertEquals(robotsAllow("", agent, "/"), true);
  assertEquals(robotsAllow(all, agent, "/"), false);
  assertEquals(robotsAllow(`${all}\nAllow: /$`, agent, "/"), true);
  assertEquals(
    robotsAllow("User-agent: GPTBot\nDisallow: /", agent, "/"),
    true,
  );
  assertEquals(
    robotsAllow(
      `User-agent: a\nUser-agent: yourhealthcheckupbot\nDisallow: /\n\nUser-agent: *\nAllow: /`,
      agent,
      "/",
    ),
    false,
  );
  assertEquals(
    robotsAllow("User-agent: *\nAllow: /\nDisallow: /*?sort", agent, "/a?sort"),
    false,
  );
});
