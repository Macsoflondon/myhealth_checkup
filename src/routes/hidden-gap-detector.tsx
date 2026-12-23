import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const HiddenGapDetectorPage = lazy(
  () => import("@/pages/HiddenGapDetectorPage"),
);

export const Route = createFileRoute("/hidden-gap-detector")({
  head: () =>
    buildRouteHead({
      title: "Hidden gap detector | myhealth checkup",
      description:
        "Find the biomarkers your current blood test panel leaves out, and see which UK tests cover them.",
      path: "/hidden-gap-detector",
      // The tool needs a signed-in account, and public accounts have been
      // off since 8 December 2026, so visitors cannot use it. Keep it out
      // of search until accounts return.
      indexable: false,
    }),
  component: HiddenGapDetectorPage,
});
