import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import TrustedProvidersPage from "@/pages/TrustedProvidersPage";

export const Route = createFileRoute("/trusted-providers")({
  head: () =>
    buildRouteHead({
      title: "UK test providers we compare",
      description:
        "The UK private test providers we compare. Each profile shows its tests and prices, and any accreditation the public registers confirm.",
      path: "/trusted-providers",
    }),
  component: TrustedProvidersPage,
});
