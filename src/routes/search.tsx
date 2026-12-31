import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import IntelligentSearchPage from "@/pages/IntelligentSearchPage";

export const Route = createFileRoute("/search")({
  head: () =>
    buildRouteHead({
      title: "Search UK blood tests",
      description:
        "Search hundreds of private blood tests from UK providers by name, biomarker or category.",
      path: "/search",
      indexable: false,
    }),
  component: IntelligentSearchPage,
});
