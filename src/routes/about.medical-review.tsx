import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const MedicalReviewPage = lazy(() => import("@/pages/MedicalReviewPage"));

export const Route = createFileRoute("/about/medical-review")({
  head: () =>
    buildRouteHead({
      title: "Medical review process | YourHealth Checkup",
      description:
        "Who our clinical reviewer is, what he reviews, how to check his registration and where pages show their review date.",
      path: "/about/medical-review",
    }),
  component: MedicalReviewPage,
});
