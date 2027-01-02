import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import PartnersPage from "@/pages/PartnersPage";

export const Route = createFileRoute("/partners")({
  head: () =>
    buildRouteHead({
      title: "Partner With YourHealth Checkup",
      description:
        "Information for UK diagnostics providers who want their tests listed on our comparison platform.",
      path: "/partners",
    }),
  component: PartnersPage,
});
