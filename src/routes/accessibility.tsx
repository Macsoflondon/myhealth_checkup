import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const AccessibilityPage = lazy(() => import("@/pages/AccessibilityPage"));

export const Route = createFileRoute("/accessibility")({
  head: () =>
    buildRouteHead({
      title: "Accessibility statement | YourHealth Checkup",
      description:
        "What we tested for accessibility, what does not meet WCAG 2.2 AA yet and how to report a problem.",
      path: "/accessibility",
    }),
  component: AccessibilityPage,
});
