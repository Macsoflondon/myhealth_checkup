import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import GeneralHealthTestPage from "@/pages/GeneralHealthTestPage";

export const Route = createFileRoute("/test/general-health")({
  // The catalogue service loads with this route, not in every page's entry script.
  loader: async ({ context }) => {
    const { educationalPanelQuery } =
      await import("@/services/educational-test-catalogue");
    // Nothing is returned: the query cache already carries the rows in the HTML.
    await context.queryClient.ensureQueryData(
      educationalPanelQuery("general-health"),
    );
  },
  head: () =>
    buildRouteHead({
      title: "General health test panels and prices | YourHealth Checkup",
      description:
        "Compare general health blood test panels from UK providers: biomarkers included, turnaround times and prices in GBP.",
      path: "/test/general-health",
    }),
  component: GeneralHealthTestPage,
});
