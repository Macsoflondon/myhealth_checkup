import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const TrustedProvidersPage = lazy(() => import("@/pages/TrustedProvidersPage"));

export const Route = createFileRoute("/trusted-providers")({
  head: () =>
    buildRouteHead({
      title: "Trusted UK test providers",
      description:
        "The UK private test providers we compare. Each profile shows its tests, prices and Trustpilot rating, and any accreditation the public registers confirm.",
      path: "/trusted-providers",
    }),
  component: TrustedProvidersPage,
});
