import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import CookiePolicyPage from "@/pages/CookiePolicyPage";

export const Route = createFileRoute("/cookies")({
  head: () =>
    buildRouteHead({
      title: "Cookie policy | YourHealth Checkup",
      description:
        "What YourHealth Checkup stores in your browser, why, how long it lasts and how to change your choice.",
      path: "/cookies",
    }),
  component: CookiePolicyPage,
});
