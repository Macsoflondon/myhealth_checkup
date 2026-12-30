import { createFileRoute } from "@tanstack/react-router";
import {
  prefetchPublicListing,
  listingSubcategory,
} from "@/services/public-listing-prefetch";
import {
  CatalogueRouteError,
  CatalogueRouteNotFound,
} from "@/components/common/catalogue-route-status";
import { findSubcategory } from "@/config/subcategoryMap";
import {
  buildSubcategoryHead,
  validateSubcategorySearch,
} from "@/lib/seo/subcategory-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const WomensHealthPage = lazy(() => import("@/pages/WomensHealthPage"));

export const Route = createFileRoute("/tests/womens-health")({
  loaderDeps: ({ search }) => ({ subcategory: listingSubcategory(search) }),
  loader: ({ context, deps, location }) =>
    prefetchPublicListing(
      context.queryClient,
      location.pathname,
      deps.subcategory,
    ),
  errorComponent: CatalogueRouteError,
  notFoundComponent: CatalogueRouteNotFound,

  validateSearch: validateSubcategorySearch,
  head: ({ match }) =>
    buildSubcategoryHead({
      title: "Women's health blood tests UK | YourHealth Checkup",
      description:
        "Compare private women's health panels covering hormones, thyroid, iron and fertility markers from UK providers.",
      path: "/tests/womens-health",
      subLabel: findSubcategory("womens-health", match.search.subcategory)
        ?.label,
    }),
  component: WomensHealthPage,
});
