import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { CatalogueRouteNotFound } from "@/components/common/catalogue-route-status";
import { legacyCategoryTarget } from "@/lib/legacy-category-routes";
import { notFoundHead } from "@/lib/seo/route-head";

export const Route = createFileRoute("/category/$slug")({
  beforeLoad: ({ params }) => {
    const target = legacyCategoryTarget(params.slug);
    if (!target) throw notFound();
    throw redirect({ href: target, statusCode: 301 });
  },
  // Only reached for a slug with no page: every known slug redirects above.
  head: () => notFoundHead(),
  notFoundComponent: CatalogueRouteNotFound,
});
