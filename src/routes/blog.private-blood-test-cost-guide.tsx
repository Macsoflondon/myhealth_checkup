import { createFileRoute } from "@tanstack/react-router";
import { buildArticleHead, withFaqData } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const PrivateBloodTestCostGuidePage = lazy(
  () => import("@/pages/PrivateBloodTestCostGuidePage"),
);

export const Route = createFileRoute("/blog/private-blood-test-cost-guide")({
  loader: async ({ context }) => {
    const [{ bloodTestsHubQueryOptions }, { costGuideFaqs }] =
      await Promise.all([
        import("@/services/blood-tests-hub"),
        import("@/data/priceGuideContent"),
      ]);
    // A failed read keeps the guide and says so in place of the tables. The
    // router marks that render, so the page cache does not keep it.
    const prices = await context.queryClient
      .ensureQueryData(bloodTestsHubQueryOptions)
      .catch(() => null);
    // Only the questions travel with the route. The page reads the tables from
    // the query cache.
    return { faqs: costGuideFaqs(prices) };
  },
  head: ({ loaderData }) =>
    withFaqData(
      buildArticleHead({
        title: "Private blood test cost in the UK",
        description:
          "What a private blood test price covers in the UK, what it can leave out, and where to compare what each provider charges.",
        path: "/blog/private-blood-test-cost-guide",
        datePublished: "2026-07-19",
        dateModified: "2026-12-31",
      }),
      loaderData?.faqs ?? [],
    ),
  component: PrivateBloodTestCostGuidePage,
});
