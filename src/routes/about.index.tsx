import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import AboutUsPage from "@/pages/AboutUsPage";

export const Route = createFileRoute("/about/")({
  head: () =>
    buildRouteHead({
      title: "About YourHealth Checkup | Our mission",
      description:
        "How YourHealth Checkup compares UK private diagnostics independently, with transparent pricing and full biomarker lists.",
      path: "/about",
    }),
  component: AboutUsPage,
});
