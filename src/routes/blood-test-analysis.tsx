import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const BloodTestAnalysisPage = lazy(
  () => import("@/pages/BloodTestAnalysisPage"),
);

export const Route = createFileRoute("/blood-test-analysis")({
  head: () =>
    buildRouteHead({
      title: "Blood test analysis tool | YourHealth Checkup",
      description:
        "Understand what your blood test biomarkers mean in plain English, with context on typical reference ranges.",
      path: "/blood-test-analysis",
      // The tool needs a signed-in account, and public accounts have been
      // off since 8 December 2026, so visitors cannot use it. Keep it out
      // of search until accounts return.
      indexable: false,
    }),
  component: BloodTestAnalysisPage,
});
