import { Suspense } from "react";
import { useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { lazyWithRetry } from "@/lib/lazyWithRetry";

// The full site 404 page (header, search, popular pages, footer), loaded only
// when a route reports a miss, so a visitor never lands on a dead end.
const NotFoundPage = lazyWithRetry(() => import("@/pages/NotFound"));

export function CatalogueRouteError() {
  const router = useRouter();
  return (
    // White, as the pages are: the body behind it is navy, like the text.
    <main className="min-h-screen bg-white px-4 py-12 text-brand-navy">
      <div className="container mx-auto">
        <h1 className="type-page-title">We could not load this page</h1>
        <p className="mt-4">
          Our list of tests did not answer. Please try again in a moment.
        </p>
        <Button className="mt-6" onClick={() => void router.invalidate()}>
          Try again
        </Button>
        <p className="mt-6">
          <a href="/" className="underline underline-offset-4">
            Go to the home page
          </a>
        </p>
      </div>
    </main>
  );
}
/**
 * Rendered when a route's loader throws notFound(). Pair the route with
 * notFoundHead() so the server-rendered 404 also carries noindex.
 */
export function CatalogueRouteNotFound() {
  return (
    <Suspense
      fallback={<main className="container mx-auto min-h-96 px-4 py-12" />}
    >
      <NotFoundPage />
    </Suspense>
  );
}
