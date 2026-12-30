import { createFileRoute, notFound } from "@tanstack/react-router";
import { CatalogueRouteNotFound } from "@/components/common/catalogue-route-status";
import {
  buildRouteHead,
  canonicalUrl,
  notFoundHead,
} from "@/lib/seo/route-head";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { buildBreadcrumbSchema } from "@/lib/seo/structured-data";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const BiomarkerGuidePage = lazy(() => import("@/pages/BiomarkerGuidePage"));

const SITE_URL = "https://myhealthcheckup.co.uk";

const jsonLdScript = (node: unknown) => ({
  type: "application/ld+json",
  children: serializeJsonLd(node),
});

export const Route = createFileRoute("/guides/$slug")({
  // Guide copy loads with this route only. An unknown slug is a 404 rather
  // than an indexable page titled with whatever was typed into the address.
  loader: async ({ params }) => {
    const { guidesBySlug } = await import("@/data/biomarkerGuides");
    const guide = guidesBySlug(params.slug);
    if (!guide) throw notFound();
    return {
      slug: guide.slug,
      title: guide.title,
      description: guide.description,
      keyword: guide.keyword,
      faqs: guide.faqs,
    };
  },
  // Title, description and structured data come from the guide itself and
  // ship in the server-rendered HTML, so crawlers see what the page shows.
  head: ({ loaderData }) => {
    if (!loaderData) return notFoundHead();
    const path = `/guides/${loaderData.slug}`;
    const url = canonicalUrl(path);
    const base = buildRouteHead({
      title: loaderData.title,
      description: loaderData.description,
      path,
      type: "article",
    });
    return {
      ...base,
      scripts: [
        jsonLdScript(
          buildBreadcrumbSchema([
            { name: "Home", url: SITE_URL },
            { name: "Guides", url: `${SITE_URL}/guides` },
            { name: loaderData.keyword, url },
          ]),
        ),
        jsonLdScript({
          "@context": "https://schema.org",
          "@type": "Article",
          headline: loaderData.title,
          description: loaderData.description,
          url,
          mainEntityOfPage: url,
          inLanguage: "en-GB",
          isAccessibleForFree: true,
          author: { "@type": "Organization", name: "YourHealth Checkup" },
          publisher: {
            "@type": "Organization",
            name: "YOURHEALTH CHECKUP LTD",
            url: SITE_URL,
          },
        }),
        // The same questions and answers render visibly on the page.
        jsonLdScript({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: loaderData.faqs.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }),
      ],
    };
  },
  component: BiomarkerGuidePage,
  notFoundComponent: CatalogueRouteNotFound,
});
