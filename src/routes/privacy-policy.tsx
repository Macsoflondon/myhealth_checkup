import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const PrivacyPolicyPage = lazy(() => import("@/pages/PrivacyPolicyPage"));

export const Route = createFileRoute("/privacy-policy")({
  head: () =>
    buildRouteHead({
      title: "Privacy policy | YourHealth Checkup",
      description:
        "What personal data YourHealth Checkup uses, why, who receives it, how long we keep it and how to use your rights.",
      path: "/privacy-policy",
    }),
  component: PrivacyPolicyPage,
});
