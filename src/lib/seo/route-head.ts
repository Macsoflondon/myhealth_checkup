import { getTestDisplayName } from "@/lib/test-display-name";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import {
  providerPageDescription,
  providerPageTitle,
} from "@/lib/seo/provider-page-description";
import {
  buildBreadcrumbSchema,
  buildProviderSchema,
  buildTestSchema,
  type JsonLdNode,
} from "@/lib/seo/structured-data";

const SITE_URL = "https://myhealthcheckup.co.uk";

interface RouteHeadInput {
  /** Page title, under 60 characters including the brand suffix. */
  readonly title: string;
  /** Meta description, under 160 characters. */
  readonly description: string;
  /** Absolute path beginning with a slash, e.g. "/tests/thyroid". */
  readonly path: string;
  /** Open Graph type; defaults to "website". */
  readonly type?: "website" | "article";
  /** Absolute https share image (1200x630) for og:image and twitter:image. */
  readonly image?: { readonly url: string; readonly alt: string };
  /**
   * False for pages that only show results built from the visitor's own
   * input (search, quiz answers, picked tests): crawlers follow their links
   * but never index them. Keep such pages out of the sitemap too.
   */
  readonly indexable?: boolean;
}

type HeadMetaEntry = {
  title?: string;
  property?: string;
  name?: string;
  content?: string;
};

/** Site share card served from public/og-image.png (1200x630). */
export const DEFAULT_SHARE_IMAGE_URL = `${SITE_URL}/og-image.png`;

/**
 * Normalises a route path so canonical and og:url always describe the same
 * page: leading slash enforced, query/hash and trailing slash removed.
 */
export const canonicalUrl = (path: string): string => {
  const withoutQuery = path.split(/[?#]/)[0] ?? "";
  const withSlash = withoutQuery.startsWith("/")
    ? withoutQuery
    : `/${withoutQuery}`;
  const trimmed = withSlash.length > 1 ? withSlash.replace(/\/+$/, "") : "/";
  return `${SITE_URL}${trimmed === "/" ? "" : trimmed}` || SITE_URL;
};

/**
 * Builds the per-route head metadata (title, description, Open Graph, Twitter
 * and canonical) so every public page ships unique, crawlable metadata during
 * server rendering rather than relying on the site-wide defaults.
 */
const BRAND = "YourHealth Checkup";

/** Ensures every page title carries the brand suffix exactly once. */
export const withBrand = (title: string): string => {
  if (title.toLowerCase().includes(BRAND.toLowerCase())) return title;
  const topic = title.split(" | ")[0]?.trim() || title;
  return `${topic} | ${BRAND}`;
};

/**
 * The page names itself as its British English version and as the default. An
 * alternate must be the same page in another language, and the site has one
 * address per page. Until 31/12/2026 the root route named the homepage for
 * every page, errors included.
 */
const alternateLinks = (url: string) =>
  ["en-gb", "x-default"].map((hrefLang) => ({
    rel: "alternate",
    hrefLang,
    href: url,
  }));

export const buildRouteHead = ({
  title: rawTitle,
  description,
  path,
  type = "website",
  image,
  indexable = true,
}: RouteHeadInput) => {
  const title = withBrand(rawTitle);
  const url = canonicalUrl(path);
  const imageMeta: HeadMetaEntry[] = image
    ? [
        { property: "og:image", content: image.url },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: image.alt },
        { name: "twitter:image", content: image.url },
        { name: "twitter:image:alt", content: image.alt },
      ]
    : [];

  const meta: HeadMetaEntry[] = [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:type", content: type },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:card", content: "summary_large_image" },
    { property: "og:locale", content: "en_GB" },
    ...imageMeta,
    ...(indexable ? [] : [{ name: "robots", content: "noindex, follow" }]),
  ];

  return {
    meta,
    links: [
      { rel: "canonical", href: url },
      ...(indexable ? alternateLinks(url) : []),
    ],
    scripts: breadcrumbScripts(title, url),
  };
};

/**
 * Home > page BreadcrumbList for the server-rendered head, so every route
 * built here carries one (the content plan asks for it on every page).
 * Only real URLs are listed: the homepage and the page itself.
 */
function breadcrumbScripts(title: string, url: string) {
  if (url === SITE_URL) return [];
  const name = title.split(" | ")[0]?.trim() || title;
  return [
    {
      type: "application/ld+json",
      children: serializeJsonLd(
        buildBreadcrumbSchema([
          { name: "Home", url: SITE_URL },
          { name, url },
        ]),
      ),
    },
  ];
}

/**
 * Head for a route whose loader found nothing to show. The response is a
 * 404, and the page must never be indexed under the requested address.
 */
export const notFoundHead = () => ({
  meta: [
    { title: withBrand("Page not found (404)") },
    { name: "robots", content: "noindex, follow" },
  ],
});

/**
 * What the root head tells search engines. An address no route answers has only
 * the root head, so it must not ask to be indexed or go without a title there.
 * Until 30/12/2026 it answered 404 with "index, follow".
 */
export const rootIndexingMeta = (
  matches: ReadonlyArray<{
    readonly status: string;
    readonly _notFound?: boolean;
  }>,
) =>
  matches.some((match) => match._notFound || match.status === "notFound")
    ? notFoundHead().meta
    : [{ name: "robots", content: "index, follow" }];

/**
 * Head metadata for private, non-indexable routes (auth, account dashboards).
 * These are intentionally excluded from sitemap.xml and blocked in robots.txt,
 * so they also carry an explicit noindex directive.
 */
export const buildPrivateRouteHead = (title: string) => ({
  meta: [
    { title: withBrand(title) },
    { name: "robots", content: "noindex, nofollow" },
    { name: "googlebot", content: "noindex, nofollow" },
  ],
});

interface ArticleHeadInput extends RouteHeadInput {
  /** ISO date (YYYY-MM-DD) the article was first published. */
  readonly datePublished: string;
  /** ISO date (YYYY-MM-DD) the article was last reviewed. */
  readonly dateModified?: string;
}

/**
 * Head metadata for editorial articles: adds server-rendered Article JSON-LD
 * on top of the standard per-route tags so rich snippets are crawlable.
 */
export const buildArticleHead = ({
  title,
  description,
  path,
  datePublished,
  dateModified,
}: ArticleHeadInput) => {
  const base = buildRouteHead({ title, description, path, type: "article" });
  const url = canonicalUrl(path);

  return {
    ...base,
    scripts: [
      ...base.scripts,
      {
        type: "application/ld+json",
        children: serializeJsonLd({
          "@context": "https://schema.org",
          "@type": "Article",
          headline: title,
          description,
          url,
          mainEntityOfPage: url,
          inLanguage: "en-GB",
          datePublished,
          dateModified: dateModified ?? datePublished,
          isAccessibleForFree: true,
          author: { "@type": "Organization", name: "YourHealth Checkup" },
          publisher: {
            "@type": "Organization",
            name: "YOURHEALTH CHECKUP LTD",
            url: SITE_URL,
          },
        }),
      },
    ],
  };
};

/** An article's head with the FAQ data of the questions the page shows. */
export const withFaqData = (
  head: ReturnType<typeof buildArticleHead>,
  faqs: readonly { readonly q: string; readonly a: string }[],
) =>
  faqs.length === 0
    ? head
    : {
        ...head,
        scripts: [
          ...head.scripts,
          {
            type: "application/ld+json",
            children: serializeJsonLd({
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: faqs.map((faq) => ({
                "@type": "Question",
                name: faq.q,
                acceptedAnswer: { "@type": "Answer", text: faq.a },
              })),
            }),
          },
        ],
      };

/**
 * Head metadata for test category pages: adds CollectionPage JSON-LD so search
 * engines understand the page lists comparable diagnostic products.
 */
export const buildCollectionHead = ({
  title,
  description,
  path,
}: RouteHeadInput) => {
  const base = buildRouteHead({ title, description, path });
  const url = canonicalUrl(path);

  return {
    ...base,
    scripts: [
      {
        type: "application/ld+json",
        children: serializeJsonLd({
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          "@id": `${url}#page`,
          name: title,
          description,
          url,
          inLanguage: "en-GB",
          isPartOf: {
            "@type": "WebSite",
            name: "YourHealth Checkup",
            url: SITE_URL,
          },
          about: {
            "@type": "Thing",
            name: "Private diagnostic test comparison",
          },
          breadcrumb: { "@id": `${url}#breadcrumb` },
          provider: {
            "@type": "Organization",
            name: "YOURHEALTH CHECKUP LTD",
            url: SITE_URL,
          },
        }),
      },
      {
        type: "application/ld+json",
        children: serializeJsonLd({
          ...buildBreadcrumbSchema([
            { name: "Home", url: SITE_URL },
            { name: title.split(" | ")[0] ?? title, url },
          ]),
          "@id": `${url}#breadcrumb`,
        }),
      },
    ],
  };
};

interface ProviderHeadInput {
  readonly providerId: string;
  readonly providerName: string;
  readonly rating?: number | null;
  readonly reviewCount?: number | null;
}

/**
 * Head metadata for a provider profile route. The canonical, og:url and the
 * JSON-LD url are all derived from the same provider id, so a provider page
 * can never advertise another page's path.
 */
export const buildProviderHead = ({
  providerId,
  providerName,
  rating,
  reviewCount,
}: ProviderHeadInput) => {
  const path = `/provider/${providerId}`;
  const url = canonicalUrl(path);
  const title = providerPageTitle(providerName);
  const description = providerPageDescription(providerName, null);
  const base = buildRouteHead({ title, description, path });

  return {
    ...base,
    scripts: toJsonLdScripts(
      buildProviderSchema({
        providerName,
        url,
        description,
        rating,
        reviewCount,
      }),
    ),
  };
};

interface TestHeadInput {
  readonly providerId: string;
  readonly providerName: string;
  readonly testId: string;
  readonly testName: string;
  readonly priceGbp?: number | null;
  /** The collection route that price buys, e.g. "Clinic blood draw". */
  readonly priceRoute?: string | null;
  readonly biomarkerCount?: number | null;
  /** True on sale, false sold out, null or absent when it is not known. */
  readonly inStock?: boolean | null;
  /** The provider's own words for it, such as "Up to 150 biomarkers". */
  readonly biomarkerLabel?: string | null;
  /**
   * An add-on cannot be bought on its own: search engines do not list its
   * page, and its structured data holds no product and no offer.
   */
  readonly isAddon?: boolean;
}

/**
 * Head metadata for a provider test detail route, including MedicalTest and
 * BreadcrumbList structured data pinned to this exact test path.
 */
export const buildTestHead = ({
  providerId,
  providerName,
  testId,
  testName,
  priceGbp,
  priceRoute,
  biomarkerCount,
  inStock,
  biomarkerLabel,
  isAddon = false,
}: TestHeadInput) => {
  const path = `/provider/${providerId}/tests/${testId}`;
  const url = canonicalUrl(path);
  const displayName = getTestDisplayName(testName);
  const fullTitle = `${displayName} | ${providerName} | YourHealth Checkup`;
  const shortTitle = `${displayName} | YourHealth Checkup`;
  const title =
    fullTitle.length < 60
      ? fullTitle
      : shortTitle.length < 60
        ? shortTitle
        : `${displayName.slice(0, 38).trimEnd()}… | YourHealth Checkup`;
  const fullDescription = `Compare ${displayName} from ${providerName} with UK providers. Check prices, biomarkers, sample collection options and typical result times.`;
  // The content plan caps meta descriptions below 155 characters.
  const description =
    fullDescription.length < 155
      ? fullDescription
      : `${fullDescription.slice(0, 153).replace(/\s+\S*$/, "")}…`;
  const base = buildRouteHead({
    title,
    description,
    path,
    indexable: !isAddon,
  });

  return {
    ...base,
    scripts: toJsonLdScripts(
      buildTestSchema({
        testName: displayName,
        providerName,
        providerId,
        url,
        description,
        priceGbp,
        priceRoute,
        biomarkerCount,
        inStock,
        biomarkerLabel,
        isAddon,
      }),
    ),
  };
};

const toJsonLdScripts = (graph: readonly JsonLdNode[]) =>
  graph.map((node) => ({
    type: "application/ld+json",
    children: serializeJsonLd(node),
  }));
