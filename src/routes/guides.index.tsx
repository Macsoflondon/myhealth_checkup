import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import BiomarkerGuidesIndexPage from "@/pages/BiomarkerGuidesIndexPage";

export const Route = createFileRoute("/guides/")({
  head: () =>
    buildRouteHead({
      title: "Biomarker guides | YourHealth Checkup",
      description:
        "In-depth guides explaining what each biomarker measures, why it matters and how to interpret private test results.",
      path: "/guides",
    }),
  component: BiomarkerGuidesIndexPage,
});
