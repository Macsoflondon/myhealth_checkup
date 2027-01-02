import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const HowWeRankPage = lazy(() => import("@/pages/HowWeRankPage"));

export const Route = createFileRoute("/how-we-rank")({
  head: () =>
    buildRouteHead({
      title: "How we rank tests | YourHealth Checkup",
      description:
        "The order each list of tests uses, what Most popular means, what our prices include and whether any provider pays us commission.",
      path: "/how-we-rank",
    }),
  component: HowWeRankPage,
});
