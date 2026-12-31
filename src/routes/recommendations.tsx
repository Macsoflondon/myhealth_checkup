import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import RecommendationsPage from "@/pages/RecommendationsPage";

export const Route = createFileRoute("/recommendations")({
  head: () =>
    buildRouteHead({
      title: "Your test recommendations | YourHealth Checkup",
      description:
        "Review private blood tests matched to your answers, with biomarkers, prices in GBP and turnaround times side by side.",
      path: "/recommendations",
      indexable: false,
    }),
  component: RecommendationsPage,
});
