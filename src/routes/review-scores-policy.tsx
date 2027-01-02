import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const ReviewScoresPolicyPage = lazy(
  () => import("@/pages/ReviewScoresPolicyPage"),
);

export const Route = createFileRoute("/review-scores-policy")({
  head: () =>
    buildRouteHead({
      title: "Review scores policy | YourHealth Checkup",
      description:
        "Which provider review scores we show, where they come from, what we check and do not check, when we hide one and how to report a score that looks wrong.",
      path: "/review-scores-policy",
    }),
  component: ReviewScoresPolicyPage,
});
