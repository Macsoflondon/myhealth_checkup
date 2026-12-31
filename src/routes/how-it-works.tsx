import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import HowItWorksPage from "@/pages/HowItWorksPage";

export const Route = createFileRoute("/how-it-works")({
  head: () =>
    buildRouteHead({
      title: "How YourHealth Checkup Works",
      description:
        "Search, compare and choose a private health test in three steps, with clear pricing and biomarker detail.",
      path: "/how-it-works",
    }),
  component: HowItWorksPage,
});
