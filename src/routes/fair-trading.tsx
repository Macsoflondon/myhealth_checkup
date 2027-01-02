import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const FairTradingPolicyPage = lazy(
  () => import("@/pages/FairTradingPolicyPage"),
);

export const Route = createFileRoute("/fair-trading")({
  head: () =>
    buildRouteHead({
      title: "Fair trading statement | YourHealth Checkup",
      description:
        "Our commitments on clear pricing, honest comparison and fair treatment, and the consumer law guidance we aim to follow.",
      path: "/fair-trading",
    }),
  component: FairTradingPolicyPage,
});
