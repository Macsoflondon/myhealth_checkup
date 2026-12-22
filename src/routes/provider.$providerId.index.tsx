import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { CatalogueRouteNotFound } from "@/components/common/catalogue-route-status";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";
import {
  getProviderName,
  normalizeProviderId,
  PROVIDER_NAMES,
} from "@/constants/providers";
import { buildProviderHead, notFoundHead } from "@/lib/seo/route-head";

const ProviderProfilePage = lazy(() => import("@/pages/ProviderProfilePage"));

export const Route = createFileRoute("/provider/$providerId/")({
  beforeLoad: ({ params }) => {
    const providerId = normalizeProviderId(params.providerId);
    if (providerId !== params.providerId) {
      throw redirect({
        to: "/provider/$providerId",
        params: { providerId },
        statusCode: 301,
        replace: true,
      });
    }
    // Only listed providers have a profile; anything else is a 404.
    if (!Object.prototype.hasOwnProperty.call(PROVIDER_NAMES, providerId)) {
      throw notFound();
    }
  },
  head: ({ params }) =>
    Object.prototype.hasOwnProperty.call(
      PROVIDER_NAMES,
      normalizeProviderId(params.providerId),
    )
      ? buildProviderHead({
          providerId: params.providerId,
          providerName: getProviderName(params.providerId),
        })
      : notFoundHead(),
  component: ProviderProfilePage,
  notFoundComponent: CatalogueRouteNotFound,
});
