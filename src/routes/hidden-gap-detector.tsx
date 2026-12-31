import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import HiddenGapDetectorPage from "@/pages/HiddenGapDetectorPage";

export const Route = createFileRoute("/hidden-gap-detector")({
  head: () =>
    buildRouteHead({
      title: "Hidden gap detector | YourHealth Checkup",
      description:
        "See which free checks the NHS offers at your age, which areas a usual health check often leaves out, and which UK private tests cover them.",
      path: "/hidden-gap-detector",
    }),
  component: HiddenGapDetectorPage,
});
