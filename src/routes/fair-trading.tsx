import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import FairTradingPolicyPage from "@/pages/FairTradingPolicyPage";

export const Route = createFileRoute("/fair-trading")({
  head: () =>
    buildRouteHead({
      title: "Fair trading statement | YourHealth Checkup",
      description:
        "Our commitments on transparent pricing, honest comparison and CMA-compliant consumer information.",
      path: "/fair-trading",
    }),
  component: FairTradingPolicyPage,
});
