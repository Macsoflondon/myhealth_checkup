import { createFileRoute, notFound } from "@tanstack/react-router";
import { CatalogueRouteNotFound } from "@/components/common/catalogue-route-status";
import {
  buildRouteHead,
  DEFAULT_SHARE_IMAGE_URL,
  notFoundHead,
} from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const SymptomDetailPage = lazy(() => import("@/pages/SymptomDetailPage"));

export const Route = createFileRoute("/compare/symptoms/$symptomSlug")({
  // The page data loads with this route, not in every page's entry script.
  loader: async ({ params }) => {
    const { symptomPages } = await import("@/data/symptomPages");
    const match = symptomPages.find((s) => s.slug === params.symptomSlug);
    if (!match) throw notFound();
    return { name: match.name };
  },
  head: ({ params, loaderData }) => {
    if (!loaderData) return notFoundHead();
    const symptom = loaderData?.name ? { name: loaderData.name } : undefined;
    const name = symptom?.name ?? "your symptom";

    return buildRouteHead({
      title: `Blood tests for ${name.toLowerCase()} | YourHealth Checkup`,
      description: symptom
        ? `Compare private blood tests for ${name.toLowerCase()}: price in GBP, biomarkers included, sample method and typical turnaround across UKAS-accredited UK providers.`
        : "Compare private blood tests by symptom: price in GBP, biomarkers included, sample method and typical turnaround across UKAS-accredited UK providers.",
      path: `/compare/symptoms/${params.symptomSlug}`,
      image: {
        url: DEFAULT_SHARE_IMAGE_URL,
        alt: `YourHealth Checkup: compare private blood tests for ${name.toLowerCase()}`,
      },
    });
  },
  component: SymptomDetailPage,
  notFoundComponent: CatalogueRouteNotFound,
});
