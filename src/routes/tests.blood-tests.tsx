import { createFileRoute } from "@tanstack/react-router";
import {
  CatalogueRouteError,
  CatalogueRouteNotFound,
} from "@/components/common/catalogue-route-status";
import { buildCollectionHead } from "@/lib/seo/route-head";
import { serializeJsonLd } from "@/lib/seo/json-ld";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";
import {
  BLOOD_TESTS_HUB_META,
  BLOOD_TESTS_HUB_PATH,
} from "@/data/bloodTestsHubContent";

const BloodTestsHubPage = lazy(() => import("@/pages/BloodTestsHubPage"));

/**
 * Blood tests hub (content plan keyword row "private blood test, full body
 * blood test, compare blood tests UK"). This static route takes precedence
 * over /tests/$category, which has no "blood-tests" category and returned 404.
 */
export const Route = createFileRoute("/tests/blood-tests")({
  loader: async ({ context }) => {
    // Imported on demand to keep the catalogue code out of the startup chunk.
    const [{ bloodTestsHubQueryOptions }, { bloodTestFaqs }] =
      await Promise.all([
        import("@/services/blood-tests-hub"),
        import("@/data/bloodTestsHubContent"),
      ]);
    const hub = await context.queryClient.ensureQueryData(
      bloodTestsHubQueryOptions,
    );
    // Only the questions travel with the route; the page reads the tables
    // from the query cache, so the HTML carries each row once.
    return { faqs: bloodTestFaqs(hub) };
  },
  errorComponent: CatalogueRouteError,
  notFoundComponent: CatalogueRouteNotFound,

  head: ({ loaderData }) => {
    const base = buildCollectionHead({
      title: BLOOD_TESTS_HUB_META.title,
      description: BLOOD_TESTS_HUB_META.description,
      path: BLOOD_TESTS_HUB_PATH,
    });
    if (!loaderData?.faqs.length) return base;
    return {
      ...base,
      scripts: [
        ...base.scripts,
        {
          type: "application/ld+json",
          children: serializeJsonLd({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: loaderData.faqs.map((faq) => ({
              "@type": "Question",
              name: faq.question,
              acceptedAnswer: { "@type": "Answer", text: faq.answer },
            })),
          }),
        },
      ],
    };
  },
  component: BloodTestsHubPage,
});
