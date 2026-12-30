import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const ComparisonResultsPage = lazy(
  () => import("@/pages/ComparisonResultsPage"),
);

export const Route = createFileRoute("/compare/results")({
  head: () =>
    buildRouteHead({
      title: "Your test comparison | YourHealth Checkup",
      description:
        "Your selected private blood tests side by side: price in GBP, biomarkers included, sample method and typical turnaround.",
      path: "/compare/results",
      indexable: false,
    }),
  component: ComparisonResultsPage,
});
