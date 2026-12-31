import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import MaleHormoneTestPage from "@/pages/MaleHormoneTestPage";

export const Route = createFileRoute("/test/male-hormones")({
  // The catalogue service loads with this route, not in every page's entry script.
  loader: async ({ context }) => {
    const { educationalPanelQuery } =
      await import("@/services/educational-test-catalogue");
    // Nothing is returned: the query cache already carries the rows in the HTML.
    await context.queryClient.ensureQueryData(
      educationalPanelQuery("male-hormones"),
    );
  },
  head: () =>
    buildRouteHead({
      title: "Male hormone blood tests compared | YourHealth Checkup",
      description:
        "Compare male hormone blood tests across UK providers: biomarkers, sample methods, turnaround times and prices in GBP.",
      path: "/test/male-hormones",
    }),
  component: MaleHormoneTestPage,
});
