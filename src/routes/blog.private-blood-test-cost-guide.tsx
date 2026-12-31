import { createFileRoute } from "@tanstack/react-router";
import { buildArticleHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const PrivateBloodTestCostGuidePage = lazy(
  () => import("@/pages/PrivateBloodTestCostGuidePage"),
);

export const Route = createFileRoute("/blog/private-blood-test-cost-guide")({
  head: () =>
    buildArticleHead({
      title: "Private blood test cost in the UK",
      description:
        "What a private blood test price covers in the UK, what it can leave out, and where to compare what each provider charges.",
      path: "/blog/private-blood-test-cost-guide",
      datePublished: "2026-07-19",
    }),
  component: PrivateBloodTestCostGuidePage,
});
