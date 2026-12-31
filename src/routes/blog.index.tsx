import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";
import { providerArticlesQuery } from "@/lib/blog/article-query";

const HealthBlogPage = lazy(() => import("@/pages/HealthBlogPage"));

export const Route = createFileRoute("/blog/")({
  // Nothing is returned: the query cache already carries the articles in the HTML.
  loader: async ({ context }) => {
    // Does not throw: the page says so when the articles could not be read,
    // and the router keeps such a render out of the page cache.
    await context.queryClient.prefetchQuery(providerArticlesQuery);
  },
  head: () =>
    buildRouteHead({
      title: "Health Resource Hub | YourHealth Checkup",
      description:
        "Evidence-led articles on private diagnostics in the UK: what to test, how testing works and how to read your results.",
      path: "/blog",
    }),
  component: HealthBlogPage,
});
