import { createFileRoute, notFound } from "@tanstack/react-router";
import {
  prefetchPublicListing,
  listingSubcategory,
} from "@/services/public-listing-prefetch";
import {
  CatalogueRouteError,
  CatalogueRouteNotFound,
} from "@/components/common/catalogue-route-status";
import { buildRouteHead, notFoundHead } from "@/lib/seo/route-head";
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
    const [{ getCategoryContent }, { categoryPath, isLinkableCategory }] =
      await Promise.all([
        import("@/data/categoryContent"),
        import("@/lib/internal-links"),
      ]);
    const content = getCategoryContent(params.category);
    if (!content) throw notFound();
    await prefetchPublicListing(
      context.queryClient,
      location.pathname,
      deps.subcategory,
      params.category,
    );
    // Aliases such as /tests/men or /tests/cardiac, and /tests/heart-health
    // beside the /tests/heart page, render a category that lives at another
    // address. They name that address as canonical so one page is indexed.
    return {
      slug: content.slug,
      canonicalPath: isLinkableCategory(content.slug)
        ? categoryPath(content.slug)
        : `/tests/${content.slug}`,
    };
  },
  errorComponent: CatalogueRouteError,
  notFoundComponent: CatalogueRouteNotFound,

  head: ({ loaderData }) => {
    if (!loaderData) return notFoundHead();
    const label = toLabel(loaderData.slug);
    return buildRouteHead({
      title: `${label} blood tests compared | myhealth checkup`,
      description: `Compare ${label.toLowerCase()} blood tests from UK providers: biomarkers included, sample methods, turnaround times and prices in GBP.`,
      path: loaderData.canonicalPath,
    });
  },
  component: CategoryLandingPage,
});
