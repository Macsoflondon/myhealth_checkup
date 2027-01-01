import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import SitemapPage from "@/pages/SitemapPage";

export const Route = createFileRoute("/sitemap")({
  head: () =>
    buildRouteHead({
      title: "Site map | YourHealth Checkup",
      description:
        "The sections of YourHealth Checkup in one list: test comparisons, categories, providers, tools, guides and legal information.",
      path: "/sitemap",
    }),
  component: SitemapPage,
});
