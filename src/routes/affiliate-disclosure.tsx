import { COMMISSION } from "@/lib/affiliate/commission-disclosure";
import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const AffiliateDisclosurePage = lazy(
  () => import("@/pages/AffiliateDisclosurePage"),
);

export const Route = createFileRoute("/affiliate-disclosure")({
  head: () =>
    buildRouteHead({
      title: "Affiliate disclosure | YourHealth Checkup",
      description: `${COMMISSION.statement} How we disclose commission on YourHealth Checkup, and why it does not change the order of results.`,
      path: "/affiliate-disclosure",
    }),
  component: AffiliateDisclosurePage,
});
