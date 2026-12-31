import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead, DEFAULT_SHARE_IMAGE_URL } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const CompareBySymptomPage = lazy(() => import("@/pages/CompareBySymptomPage"));

export const Route = createFileRoute("/compare/symptoms/")({
  head: () =>
    buildRouteHead({
      title: "Compare blood tests by symptom | YourHealth Checkup",
      description:
        "Compare private blood tests by symptom, such as fatigue, hair loss or low mood. See prices in pounds, biomarkers and result times.",
      path: "/compare/symptoms",
      image: {
        url: DEFAULT_SHARE_IMAGE_URL,
        alt: "YourHealth Checkup: compare private blood tests by symptom",
      },
    }),
  component: CompareBySymptomPage,
});
