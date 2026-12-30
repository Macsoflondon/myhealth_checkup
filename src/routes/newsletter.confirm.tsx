import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const NewsletterConfirmPage = lazy(
  () => import("@/pages/NewsletterConfirmPage"),
);

// Reached only from the link in a confirmation email. The token rides after
// "#" and never reaches the server, so every visitor gets the same page. Not
// indexed and not in the sitemap.
export const Route = createFileRoute("/newsletter/confirm")({
  head: () =>
    buildRouteHead({
      title: "Confirm your subscription | YourHealth Checkup",
      description:
        "Confirm your email address to get YourHealth Checkup emails about new tests and providers.",
      path: "/newsletter/confirm",
      indexable: false,
    }),
  component: NewsletterConfirmPage,
});
