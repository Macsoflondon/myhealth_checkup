import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const NewsletterUnsubscribePage = lazy(
  () => import("@/pages/NewsletterUnsubscribePage"),
);

// Reached only from the unsubscribe link in an email. The token rides after
// "#" and never reaches the server, so every visitor gets the same page. Not
// indexed and not in the sitemap.
export const Route = createFileRoute("/newsletter/unsubscribe")({
  head: () =>
    buildRouteHead({
      title: "Unsubscribe | YourHealth Checkup",
      description:
        "Stop YourHealth Checkup emails about new tests and providers.",
      path: "/newsletter/unsubscribe",
      indexable: false,
    }),
  component: NewsletterUnsubscribePage,
});
