import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import TestCategoriesPage from "@/pages/TestCategoriesPage";

export const Route = createFileRoute("/test-categories")({
  head: () =>
    buildRouteHead({
      title: "Blood test categories | YourHealth Checkup",
      description:
        "Browse every private blood test category we compare, from general health and hormones to cancer screening and vitamins.",
      path: "/test-categories",
    }),
  component: TestCategoriesPage,
});
