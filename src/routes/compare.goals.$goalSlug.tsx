import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const GoalDetailPage = lazy(() => import("@/pages/GoalDetailPage"));

export const Route = createFileRoute("/compare/goals/$goalSlug")({
  // The page data loads with this route, not in every page's entry script.
  loader: async ({ params }) => {
    const { goalPages } = await import("@/data/goalPages");
    const match = goalPages.find((g) => g.slug === params.goalSlug);
    return { name: match?.name ?? null };
  },
  head: ({ params, loaderData }) => {
    const goal = loaderData?.name ? { name: loaderData.name } : undefined;
    const name = goal?.name ?? "your goal";

    return buildRouteHead({
      title: `Compare tests for ${name} | myhealth checkup`,
      description: goal
        ? `Compare private blood tests for ${name.toLowerCase()}: price in GBP, biomarkers included, sample method and typical turnaround across UKAS-accredited UK providers.`
        : "Compare private blood tests by health goal: price in GBP, biomarkers included, sample method and typical turnaround across UKAS-accredited UK providers.",
      path: `/compare/goals/${params.goalSlug}`,
    });
  },
  component: GoalDetailPage,
});
