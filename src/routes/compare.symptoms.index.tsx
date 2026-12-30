import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead, DEFAULT_SHARE_IMAGE_URL } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const CompareBySymptomPage = lazy(() => import("@/pages/CompareBySymptomPage"));

export const Route = createFileRoute("/compare/symptoms/")({
  head: () =>
    buildRouteHead({
      title: "Compare blood tests by symptom | YourHealth Checkup",
      description:
        "Compare private blood tests by symptom — fatigue, hair loss, low mood and more — on price in GBP, biomarkers included and typical turnaround.",
      path: "/compare/symptoms",
      image: {
        url: DEFAULT_SHARE_IMAGE_URL,
        alt: "YourHealth Checkup: compare private blood tests by symptom",
      },
    }),
  component: CompareBySymptomPage,
});
