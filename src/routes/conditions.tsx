import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import ConditionsPage from "@/pages/ConditionsPage";

export const Route = createFileRoute("/conditions")({
  head: () =>
    buildRouteHead({
      title: "Blood tests by condition | YourHealth Checkup",
      description:
        "Find private blood tests relevant to specific health conditions, with biomarker detail and side-by-side UK provider pricing.",
      path: "/conditions",
    }),
  component: ConditionsPage,
});
