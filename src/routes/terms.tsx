import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import TermsConditionsPage from "@/pages/TermsConditionsPage";

export const Route = createFileRoute("/terms")({
  head: () =>
    buildRouteHead({
      title: "Terms of use | YourHealth Checkup",
      description:
        "The terms governing use of the YourHealth Checkup comparison platform.",
      path: "/terms",
    }),
  component: TermsConditionsPage,
});
