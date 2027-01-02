import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildCollectionHead,
  buildProviderHead,
  buildRouteHead,
  buildTestHead,
  canonicalUrl,
  notFoundHead,
} from "@/lib/seo/route-head";
import { providers } from "@/constants/providers";
import { validateJsonLd } from "@/lib/seo/structured-data";

const SITE = "https://myhealthcheckup.co.uk";

interface HeadLike {
  meta: readonly Record<string, unknown>[];
  links?: readonly Record<string, unknown>[];
  scripts?: readonly { type: string; children: string }[];
}

const metaByName = (head: HeadLike, key: "name" | "property", value: string) =>
  head.meta.find((m) => m[key] === value)?.["content"] as string | undefined;

const titleOf = (head: HeadLike) =>
  head.meta.find((m) => "title" in m)?.["title"] as string;
const canonicalOf = (head: HeadLike) =>
  head.links?.find((l) => l["rel"] === "canonical")?.["href"] as
    string | undefined;

const assertCoreTags = (head: HeadLike, expectedUrl: string) => {
  expect(titleOf(head)).toBeTruthy();
  expect(titleOf(head).length).toBeLessThanOrEqual(75);
  const description = metaByName(head, "name", "description");
  expect(description).toBeTruthy();
  expect((description ?? "").length).toBeLessThanOrEqual(200);
  expect(metaByName(head, "property", "og:title")).toBe(titleOf(head));
  expect(metaByName(head, "property", "og:description")).toBe(description);
  expect(metaByName(head, "property", "og:url")).toBe(expectedUrl);
  expect(canonicalOf(head)).toBe(expectedUrl);
  expect(expectedUrl).not.toContain("www.myhealthcheckup.co.uk");
};

describe("canonicalUrl", () => {
  it("normalises leading slashes, trailing slashes, query and hash", () => {
    expect(canonicalUrl("/")).toBe(SITE);
    expect(canonicalUrl("about")).toBe(`${SITE}/about`);
    expect(canonicalUrl("/about/")).toBe(`${SITE}/about`);
    expect(canonicalUrl("/compare?search=thyroid")).toBe(`${SITE}/compare`);
    expect(canonicalUrl("/compare#results")).toBe(`${SITE}/compare`);
  });
});

describe("homepage metadata", () => {
  const head = buildRouteHead({
    title: "YourHealth Checkup | Private Blood Tests & Health Checks UK",
    description:
      "Compare private blood tests, health checks and cancer screening from UK providers.",
    path: "/",
  });

  it("emits self-referencing canonical and Open Graph tags", () => {
    assertCoreTags(head, SITE);
  });
});

describe("provider page metadata", () => {
  const head = buildProviderHead({
    providerId: "medichecks",
    providerName: "Medichecks",
  });
  const url = `${SITE}/provider/medichecks`;

  it("emits self-referencing metadata", () => {
    assertCoreTags(head, url);
    expect(titleOf(head)).toContain("Medichecks");
  });

  it("emits valid, non-duplicated JSON-LD pinned to the provider path", () => {
    const graph = (head.scripts ?? []).map((s) => JSON.parse(s.children));
    expect(graph.map((n) => n["@type"])).toEqual([
      "MedicalBusiness",
      "BreadcrumbList",
    ]);
    expect(validateJsonLd(graph[0], { expectedUrl: url })).toEqual([]);
    expect(validateJsonLd(graph[1])).toEqual([]);
    expect(graph[1].itemListElement[0].name).toBe("Providers we compare");
  });

  it("never publishes a rating", () => {
    const bare = buildProviderHead({
      providerId: "medichecks",
      providerName: "Medichecks",
    });
    const node = JSON.parse((bare.scripts ?? [])[0].children);
    expect(node.aggregateRating).toBeUndefined();
    expect(
      validateJsonLd(node, { expectedUrl: `${SITE}/provider/medichecks` }),
    ).toEqual([]);
  });
});

describe("provider pages claim no reviews or ratings", () => {
  // Titles said "{Provider} reviews and tests" until 02/01/2027. The site
  // holds no reviews, and five providers state no score.
  const CLAIM = /\breviews?\b|\breviewed\b|\brat(?:ed|ings?)\b|\bstars?\b/i;

  it.each(providers.map(({ id, name }) => [id, name]))(
    "%s: title, description, social tags and structured data",
    (providerId, providerName) => {
      const head = buildProviderHead({ providerId, providerName });
      expect(titleOf(head)).toBe(
        `${providerName} tests and prices | YourHealth Checkup`,
      );
      assertCoreTags(head, `${SITE}/provider/${providerId}`);
      for (const entry of head.meta) {
        expect(JSON.stringify(entry)).not.toMatch(CLAIM);
        expect(JSON.stringify(entry)).not.toMatch(/trustpilot|feefo|google/i);
      }
      for (const { children } of head.scripts)
        expect(children).not.toMatch(
          /review|rating|trustpilot|feefo|"bestRating"/i,
        );
    },
  );

  it("the page adds no title or tag of its own beside the route's", () => {
    const page = readFileSync("src/pages/ProviderProfilePage.tsx", "utf8");
    expect(page).not.toMatch(/Helmet|<title|<meta|ld\+json/);
  });
});

describe("test detail metadata", () => {
  const head = buildTestHead({
    providerId: "medichecks",
    providerName: "Medichecks",
    testId: "80e3f02e-c65c-4ba3-8ce9-df49983e8a9b",
    testName: "Thalassaemia Screen Blood Test",
    priceGbp: 69,
    biomarkerCount: 12,
  });
  const url = `${SITE}/provider/medichecks/tests/80e3f02e-c65c-4ba3-8ce9-df49983e8a9b`;

  it("never points at the provider or homepage path", () => {
    assertCoreTags(head, url);
    expect(canonicalOf(head)).not.toBe(`${SITE}/provider/medichecks`);
  });

  it("emits a medical test and source-priced product with a GBP offer", () => {
    const graph = (head.scripts ?? []).map((s) => JSON.parse(s.children));
    expect(graph.map((n) => n["@type"])).toEqual([
      "MedicalTest",
      "Product",
      "BreadcrumbList",
    ]);
    expect(validateJsonLd(graph[0], { expectedUrl: url })).toEqual([]);
    expect(graph[0].offers).toBeUndefined();
    expect(graph[1].offers.priceCurrency).toBe("GBP");
    expect(graph[1].offers.price).toBe("69.00");
    expect(graph[1].offers.seller.name).toBe("Medichecks");
    expect(graph[1].offers.availability).toBeUndefined();
    expect(graph[2].itemListElement).toHaveLength(3);
    // The name the page itself has at /trusted-providers.
    expect(graph[2].itemListElement[0]).toMatchObject({
      name: "Providers we compare",
      item: `${SITE}/trusted-providers`,
    });
  });

  it("drops the offer when no price is known rather than shipping an empty field", () => {
    const noPrice = buildTestHead({
      providerId: "medichecks",
      providerName: "Medichecks",
      testId: "abc",
      testName: "Vitamin D Test",
    });
    const node = JSON.parse((noPrice.scripts ?? [])[1].children);
    expect(node.offers).toBeUndefined();
    expect(
      validateJsonLd(node, {
        expectedUrl: `${SITE}/provider/medichecks/tests/abc`,
      }),
    ).toEqual([]);
  });
});

describe("metadata uniqueness across routes", () => {
  const heads = [
    buildRouteHead({
      title: "Home | YourHealth Checkup",
      description: "Home page.",
      path: "/",
    }),
    buildProviderHead({ providerId: "medichecks", providerName: "Medichecks" }),
    buildProviderHead({ providerId: "randox", providerName: "Randox Health" }),
    buildTestHead({
      providerId: "medichecks",
      providerName: "Medichecks",
      testId: "test-a",
      testName: "Test A",
    }),
    buildTestHead({
      providerId: "medichecks",
      providerName: "Medichecks",
      testId: "test-b",
      testName: "Test B",
    }),
  ];

  it("gives every route a unique title and canonical", () => {
    expect(new Set(heads.map(titleOf)).size).toBe(heads.length);
    expect(new Set(heads.map(canonicalOf)).size).toBe(heads.length);
  });

  it("never emits duplicate canonical links or og:url tags", () => {
    for (const head of heads) {
      expect(
        (head.links ?? []).filter((l) => l["rel"] === "canonical"),
      ).toHaveLength(1);
      expect(head.meta.filter((m) => m["property"] === "og:url")).toHaveLength(
        1,
      );
    }
  });
});

describe("validateJsonLd", () => {
  it("flags missing context, empty fields and mismatched urls", () => {
    const issues = validateJsonLd(
      { "@type": "MedicalTest", name: "", url: "/relative" },
      { expectedUrl: `${SITE}/provider/x/tests/y` },
    );
    const messages = issues.map((i) => i.message).join(" | ");
    expect(messages).toContain('missing or invalid "@context"');
    expect(messages).toContain('field "name" is empty');
    expect(messages).toContain("url must be absolute");
  });

  it("flags duplicate root types", () => {
    const node = {
      "@context": "https://schema.org",
      "@type": "MedicalTest",
      name: "A",
    };
    const issues = validateJsonLd([node, { ...node, name: "B" }]);
    expect(issues.some((i) => i.message.includes("duplicate root @type"))).toBe(
      true,
    );
  });
});

describe("the language alternates of a page", () => {
  const alternates = (head: HeadLike) =>
    (head.links ?? [])
      .filter((link) => link["rel"] === "alternate")
      .map((link) => [link["hrefLang"], link["href"]]);
  const page = { title: "Page", description: "A page." };

  it("name the page itself, at its canonical address", () => {
    for (const head of [
      buildRouteHead({ ...page, path: "/" }),
      buildRouteHead({ ...page, path: "/compare?x=1" }),
      buildCollectionHead({ ...page, path: "/tests/thyroid" }),
      buildProviderHead({ providerId: "randox", providerName: "Randox" }),
      buildTestHead({
        providerId: "randox",
        providerName: "Randox",
        testId: "a",
        testName: "A",
      }),
    ])
      expect(alternates(head)).toEqual([
        ["en-gb", canonicalOf(head)],
        ["x-default", canonicalOf(head)],
      ]);
  });

  it("are left out of a page search engines may not list", () => {
    expect(
      alternates(buildRouteHead({ ...page, path: "/q", indexable: false })),
    ).toEqual([]);
    expect(alternates(notFoundHead())).toEqual([]);
  });

  it("never come from the root route, whose links reach every page", () => {
    expect(readFileSync("src/routes/__root.tsx", "utf8")).not.toMatch(
      /hrefLang|hreflang/,
    );
  });
});

describe("the words of a page's head", () => {
  it("gives each article its data once, in the route's head", () => {
    // buildArticleHead holds the Article and the breadcrumb. Until 01/01/2027
    // the testosterone page sent both a second time, in other words.
    const again = readdirSync("src/pages")
      .filter((file) => file.endsWith(".tsx"))
      .filter((file) =>
        /"@type": "(?:Article|BlogPosting)"/.test(
          readFileSync(`src/pages/${file}`, "utf8"),
        ),
      );
    expect(again).toEqual([]);
  });

  it("hold no em dash", () => {
    const files = [
      ...readdirSync("src/routes").map((file) => `src/routes/${file}`),
      ...readdirSync("src/lib/seo").map((file) => `src/lib/seo/${file}`),
    ].filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file));
    expect(files.length).toBeGreaterThan(100);
    const found = files.filter((file) =>
      readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gm, "")
        .includes("\u2014"),
    );
    expect(found).toEqual([]);
  });
});
