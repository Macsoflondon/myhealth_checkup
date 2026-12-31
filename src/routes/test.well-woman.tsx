import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const WellWomanTestPage = lazy(() => import("@/pages/WellWomanTestPage"));

export const Route = createFileRoute("/test/well-woman")({
  // The catalogue service loads with this route, not in every page's entry script.
  loader: async ({ context }) => {
    const { educationalCatalogueQuery } =
      await import("@/services/educational-test-catalogue");
    // Nothing is returned: the query cache already carries the rows in the HTML.
    await context.queryClient.ensureQueryData(educationalCatalogueQuery);
  },
  head: () =>
    buildRouteHead({
      title: "Well woman blood tests compared | YourHealth Checkup",
      description:
        "Compare well woman health panels from UK providers: biomarkers covered, sample methods, turnaround and prices in GBP.",
      path: "/test/well-woman",
    }),
  component: WellWomanTestPage,
});
