import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const AboutUsPage = lazy(() => import("@/pages/AboutUsPage"));

export const Route = createFileRoute("/about/")({
  head: () =>
    buildRouteHead({
      title: "About YourHealth Checkup | Our mission",
      description:
        "How YourHealth Checkup compares UK private diagnostics independently, with transparent pricing, full biomarker lists and accredited providers only.",
      path: "/about",
    }),
  component: AboutUsPage,
});
