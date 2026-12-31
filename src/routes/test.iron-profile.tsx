import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const IronProfileTestPage = lazy(() => import("@/pages/IronProfileTestPage"));

export const Route = createFileRoute("/test/iron-profile")({
  // The catalogue service loads with this route, not in every page's entry script.
  loader: async ({ context }) => {
    const { educationalCatalogueQuery } =
      await import("@/services/educational-test-catalogue");
    // Nothing is returned: the query cache already carries the rows in the HTML.
    await context.queryClient.ensureQueryData(educationalCatalogueQuery);
  },
  head: () =>
    buildRouteHead({
      title: "Iron profile blood tests compared | YourHealth Checkup",
      description:
        "Compare iron profile blood tests in the UK: ferritin and related biomarkers, sample methods, turnaround and prices in GBP.",
      path: "/test/iron-profile",
    }),
  component: IronProfileTestPage,
});
