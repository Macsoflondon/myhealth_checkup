import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const VitaminDTestPage = lazy(() => import("@/pages/VitaminDTestPage"));

export const Route = createFileRoute("/test/vitamin-d")({
  // The catalogue service loads with this route, not in every page's entry script.
  loader: async ({ context }) => {
    const { educationalCatalogueQuery } =
      await import("@/services/educational-test-catalogue");
    return context.queryClient.ensureQueryData(educationalCatalogueQuery);
  },
  head: () =>
    buildRouteHead({
      title: "Vitamin D blood tests compared | myhealth checkup",
      description:
        "Compare vitamin D blood tests from UK providers: sample methods, turnaround times and transparent prices in GBP.",
      path: "/test/vitamin-d",
    }),
  component: VitaminDTestPage,
});
