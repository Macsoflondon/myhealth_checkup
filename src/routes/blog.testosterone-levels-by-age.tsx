import { createFileRoute } from "@tanstack/react-router";
import { buildArticleHead } from "@/lib/seo/route-head";
import TestosteroneLevelsByAgePage from "@/pages/TestosteroneLevelsByAgePage";

export const Route = createFileRoute("/blog/testosterone-levels-by-age")({
  head: () =>
    buildArticleHead({
      title: "Testosterone levels by age",
      description:
        "An independent UK guide to how testosterone changes with age, what UK doctors call low, and how to compare private testosterone tests.",
      path: "/blog/testosterone-levels-by-age",
      datePublished: "2026-06-19",
      dateModified: "2027-01-01",
    }),
  component: TestosteroneLevelsByAgePage,
});
