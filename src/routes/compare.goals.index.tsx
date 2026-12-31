import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const CompareByGoalPage = lazy(() => import("@/pages/CompareByGoalPage"));

export const Route = createFileRoute("/compare/goals/")({
  head: () =>
    buildRouteHead({
      title: "Compare blood tests by goal | YourHealth Checkup",
      description:
        "Compare private blood tests by health goal: energy, fertility, heart health, hormones, longevity and performance. See prices, biomarkers and result times.",
      path: "/compare/goals",
    }),
  component: CompareByGoalPage,
});
