import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import {
  prefetchPublicListing,
  listingSubcategory,
} from "@/services/public-listing-prefetch";
import {
  CatalogueRouteError,
  CatalogueRouteNotFound,
} from "@/components/common/catalogue-route-status";
import { buildCollectionHead, notFoundHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const CategoryLandingPage = lazy(() => import("@/pages/CategoryLandingPage"));

// Sentence case: capitalise only the first word of the slug.
const toLabel = (slug: string): string => {
  const words = slug.split("-").filter(Boolean).join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const Route = createFileRoute("/tests/$category")({
  loaderDeps: ({ search }) => ({ subcategory: listingSubcategory(search) }),
  // An unknown slug is a 404, not an indexable "Category not found" page
  // titled with whatever was typed into the address.
  loader: async ({ context, deps, location, params }) => {
    const [{ getCategoryContent }, { categoryCanonicalPath }] =
      await Promise.all([
        import("@/data/categoryContent"),
        import("@/lib/internal-links"),
      ]);
    const content = getCategoryContent(params.category);
    if (!content) throw notFound();
    // An alias such as /tests/men or /tests/cardiac, and /tests/heart-health
    // beside the /tests/heart page, moves to the category's one address.
    const canonicalPath = categoryCanonicalPath(content.slug);
    if (location.pathname.replace(/\/+$/, "") !== canonicalPath)
      throw redirect({
        to: canonicalPath,
        search: true,
        statusCode: 301,
        replace: true,
      });
    await prefetchPublicListing(
      context.queryClient,
      location.pathname,
      deps.subcategory,
      content.slug,
    );
    return { slug: content.slug, canonicalPath };
  },
  errorComponent: CatalogueRouteError,
  notFoundComponent: CatalogueRouteNotFound,

  head: ({ loaderData }) => {
    if (!loaderData) return notFoundHead();
    const label = toLabel(loaderData.slug);
    return buildCollectionHead({
      title: `${label} blood tests compared | YourHealth Checkup`,
      description: `Compare ${label.toLowerCase()} blood tests from UK providers: biomarkers included, sample methods, turnaround times and prices in GBP.`,
      path: loaderData.canonicalPath,
    });
  },
  component: CategoryLandingPage,
});
