// Each parser against a complete copy of the provider's page, saved on
// 02/01/2027 with the reader's own user agent (fixtures/*.html.gz).
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.19";
import { listingAddress } from "../_shared/review-scores.ts";
import {
  PROVIDER_PAGES,
  type Reading,
  readStatedRating,
} from "./provider-pages.ts";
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

type Broken = Record<string, [string | RegExp, string]>;
const PAGES: Array<{
  id: string;
  platform: string;
  /** What the page gives today. */
  today: Reading;
  /** Each leaves a page that must not give a score. */
  broken: Broken;
  /** Each leaves the score and takes its listing link away. */
  unlinked: Broken;
}> = [
  {
    id: "lola-health",
    platform: "trustpilot",
    today: {
      ok: true,
      rating: 4.5,
      count: null,
      listing: "https://uk.trustpilot.com/review/lolahealth.co",
    },
    broken: {
      "score removed": ["Rated Excellent · 4.5 out of 5", "Read our reviews"],
      "out of range": ["· 4.5 out of 5", "· 7.5 out of 5"],
    },
    unlinked: {
      "another platform": ["uk.trustpilot.com/review", "www.feefo.com/reviews"],
      "another company's listing": [
        "trustpilot.com/review/lolahealth.co",
        "trustpilot.com/review/medichecks.com",
      ],
      "no links": ["<a ", "<span "],
    },
  },
  {
    id: "goodbody-clinic",
    platform: "trustpilot",
    today: {
      ok: true,
      rating: 4.8,
      count: null,
      listing: "https://uk.trustpilot.com/review/goodbodyclinic.com",
    },
    broken: {
      "another platform": ["</svg>Trustpilot</span>", "</svg>Feefo</span>"],
      "score removed": ["</strong>&nbsp;4.8", "</strong>"],
      "out of range": ["</strong>&nbsp;4.8", "</strong>&nbsp;0.8"],
    },
    unlinked: {
      // Its other Trustpilot links stay, in blocks without the score.
      "the link by the score only": [
        'class="hv_tp" href="https://uk.trustpilot.com/review/goodbodyclinic.com"',
        'class="hv_tp" href="/pages/reviews"',
      ],
      "a look-alike address": ["uk.trustpilot.com/", "trustpilot.com.example/"],
    },
  },
  {
    id: "medichecks",
    platform: "feefo",
    today: {
      ok: false,
      status: "no_listing_link",
      reason:
        "the link beside the score goes to www.medichecks.com, which does not show that it is the provider's own Feefo listing",
    },
    broken: {
      "another platform": ["Feefo 4.7/5", "Trustpilot 4.7/5"],
      "score removed": ["Feefo 4.7/5", "Feefo reviews"],
      "another scale": ["Feefo 4.7/5", "Feefo 4.7/50"],
      "out of range": ["Feefo 4.7/5", "Feefo 9.4/5"],
    },
    unlinked: {},
  },
  {
    id: "clinilabs",
    platform: "google",
    today: {
      ok: false,
      status: "no_listing_link",
      reason:
        "the link beside the score goes to share.google, which does not show that it is the provider's own Google listing",
    },
    broken: {
      "another platform": ["Google rating", "Trustpilot rating"],
      "score removed": ['data-count="4.9">4.9<', ">Loved<"],
      "out of range": ['data-count="4.9">4.9<', ">5.9<"],
    },
    unlinked: {
      "a Google search": [
        "https://share.google/1QX1WY85DiFiLB4Yw",
        "https://www.google.com/search?q=Clinilabs+Reviews",
      ],
      "another company's map listing": [
        "https://share.google/1QX1WY85DiFiLB4Yw",
        "https://www.google.com/maps/place/Another+Clinic/",
      ],
    },
  },
];

const statusOf = (reading: Reading) => (reading.ok ? "ok" : reading.status);

Deno.test("exactly the four providers that state a score are read", () => {
  assertEquals(
    Object.keys(PROVIDER_PAGES).sort(),
    PAGES.map((page) => page.id).sort(),
  );
  for (const { url } of Object.values(PROVIDER_PAGES))
    assertEquals(/trustpilot|feefo|google/.test(url), false, url);
});

for (const { id, platform, today, broken, unlinked } of PAGES) {
  Deno.test(`${id}: the page saved on 02/01/2027`, async () => {
    assertEquals(PROVIDER_PAGES[id]!.platform, platform);
    assertEquals(read(id, await savedPage(id)), today);
  });
  for (const [status, changes] of [
    ["score_not_found", broken],
    ["no_listing_link", unlinked],
  ] as const)
    for (const [change, [from, to]] of Object.entries(changes))
      Deno.test(`${id}: ${change} gives ${status}`, async () => {
        const html = changed(await savedPage(id), from, to);
        assertEquals(statusOf(read(id, html)), status);
      });
  Deno.test(`${id}: an empty page gives no score`, () =>
    assertEquals(
      statusOf(read(id, "<html><body></body></html>")),
      "score_not_found",
    ),
  );
}

Deno.test(
  "the two unlinked scores show once their pages link them",
  async () => {
    const medichecks = changed(
      await savedPage("medichecks"),
      'href="/pages/feefo-reviews"',
      'href="https://www.feefo.com/en-GB/reviews/medichecks?utm_source=site"',
    );
    assertEquals(read("medichecks", medichecks), {
      ok: true,
      rating: 4.7,
      count: null,
      listing: "https://www.feefo.com/en-GB/reviews/medichecks",
    });
    const clinilabs = changed(
      await savedPage("clinilabs"),
      "https://share.google/1QX1WY85DiFiLB4Yw",
      "https://www.google.com/maps/place/Clinilabs/@51.5,-0.1,17z",
    );
    const listing =
      "https://www.google.com/maps/place/Clinilabs/@51.5,-0.1,17z";
    assertEquals(read("clinilabs", clinilabs), {
      ok: true,
      rating: 4.9,
      count: 383,
      listing,
    });
    // The number of reviews is stored only when it is stated.
    for (const [words, count] of [
      ["on our clinic", null],
      ["from 1,383 reviews", 1383],
    ] as const)
      assertEquals(
        read("clinilabs", changed(clinilabs, "from 383 reviews", words)),
        { ok: true, rating: 4.9, count, listing },
      );
  },
);

const FEEFO = "https://www.feefo.com/en-GB/reviews/medichecks";

Deno.test("the link must stand in the same block as the score", () => {
  const ok = [
    `<a href="${FEEFO}">Feefo 4.7/5</a>`,
    `<p>Feefo <b>4.7</b>/5 <a href='${FEEFO}/'>Read them</a></p>`,
    `<div><div>Feefo</div><div>4.7/5</div><a href="${FEEFO}">All reviews</a></div>`,
    `<ul><li>Fast<li>Feefo 4.7/5 <a href=${FEEFO}>Reviews</a></ul>`,
  ];
  for (const html of ok)
    assertEquals(
      statusOf(read("medichecks", `<div>${html}</div>`)),
      "ok",
      html,
    );
  const apart = [
    `<p>Feefo 4.7/5</p><p><a href="${FEEFO}">Read them</a></p>`,
    `<ul><li>Feefo 4.7/5<li><a href="${FEEFO}">Reviews</a></ul>`,
    `<p>Feefo 4.7/5 <!-- <a href="${FEEFO}">Reviews</a> --></p>`,
    `<p>Feefo 4.7/5 <a data-href="${FEEFO}">Reviews</a></p>`,
    `<p>Feefo 4.7/5 ${FEEFO}</p>`,
    "<p>Feefo 4.7/5</p>",
  ];
  for (const html of apart)
    assertEquals(
      statusOf(read("medichecks", `<div>${html}</div>`)),
      "no_listing_link",
      html,
    );
});

Deno.test("two different scores for the platform give none", () => {
  const link = (score: string) => `<a href="${FEEFO}">Feefo ${score}/5</a>`;
  const result = read("medichecks", link("4.7") + link("4.2"));
  assertStringIncludes(result.ok ? "" : result.reason, "more than one Feefo");
});

Deno.test("a score in a comment or a script is not read", () => {
  for (const html of [
    "<!-- Feefo 4.7/5 -->",
    "<script>var t = 'Feefo 4.7/5'</script>",
  ])
    assertEquals(statusOf(read("medichecks", html)), "score_not_found");
});

Deno.test("only a listing on the named platform is a listing address", () => {
  const cases: Array<[string, string, boolean]> = [
    ["trustpilot", "https://uk.trustpilot.com/review/a.com", true],
    ["trustpilot", "https://uk.trustpilot.com/review/a.com?utm_medium=x", true],
    ["trustpilot", "http://uk.trustpilot.com/review/a.com", false],
    ["trustpilot", "https://uk.trustpilot.com/", false],
    ["trustpilot", "https://trustpilot.com.example/review/a.com", false],
    ["feefo", "https://uk.trustpilot.com/review/a.com", false],
    ["feefo", "https://www.feefo.com/en-GB/reviews/a", true],
    ["google", "https://maps.app.goo.gl/abc", true],
    ["google", "https://share.google/abc", false],
    ["elsewhere", "https://uk.trustpilot.com/review/a.com", false],
  ];
  for (const [platform, href, good] of cases)
    assertEquals(listingAddress(platform, href) !== null, good, href);
  assertEquals(listingAddress("google", null), null);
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
