import { createFileRoute } from "@tanstack/react-router";
import { buildArticleHead, withFaqData } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const FerritinVsIronComparisonGuidePage = lazy(
  () => import("@/pages/FerritinVsIronComparisonGuidePage"),
);

export const Route = createFileRoute("/blog/ferritin-vs-iron-comparison-guide")(
  {
    loader: async ({ context }) => {
      const [{ ferritinPricesQueryOptions }, { ferritinGuideFaqs }] =
        await Promise.all([
          import("@/services/blood-tests-hub"),
          import("@/data/priceGuideContent"),
        ]);
      // A failed read keeps the guide and says so in place of the tables. The
      // router marks that render, so the page cache does not keep it.
      const prices = await context.queryClient
        .ensureQueryData(ferritinPricesQueryOptions)
        .catch(() => null);
      // Only the questions travel with the route. The page reads the tables from
      // the query cache.
      return { faqs: ferritinGuideFaqs(prices) };
    },
    head: ({ loaderData }) =>
      withFaqData(
        buildArticleHead({
          title: "Ferritin vs iron: choosing a blood test",
          description:
            "Independent UK guide comparing ferritin and serum iron blood tests: what each measures, when to test and how to read your results.",
          path: "/blog/ferritin-vs-iron-comparison-guide",
          datePublished: "2026-07-19",
          dateModified: "2026-12-31",
        }),
        loaderData?.faqs ?? [],
      ),
    component: FerritinVsIronComparisonGuidePage,
  },
);
