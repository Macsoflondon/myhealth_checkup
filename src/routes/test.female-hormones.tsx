import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const FemaleHormonesTestPage = lazy(
  () => import("@/pages/FemaleHormonesTestPage"),
);

export const Route = createFileRoute("/test/female-hormones")({
  // The catalogue service loads with this route, not in every page's entry script.
  loader: async ({ context }) => {
    const { educationalCatalogueQuery } =
      await import("@/services/educational-test-catalogue");
    // Nothing is returned: the query cache already carries the rows in the HTML.
    await context.queryClient.ensureQueryData(educationalCatalogueQuery);
  },
  head: () =>
    buildRouteHead({
      title: "Female hormone blood tests compared | YourHealth Checkup",
      description:
        "Compare female hormone blood tests across UK providers: biomarkers, sample methods, turnaround times and prices in GBP.",
      path: "/test/female-hormones",
    }),
  component: FemaleHormonesTestPage,
});
