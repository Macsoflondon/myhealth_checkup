import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import ModernSlaveryPage from "@/pages/ModernSlaveryPage";

export const Route = createFileRoute("/modern-slavery")({
  head: () =>
    buildRouteHead({
      title: "Modern slavery statement | YourHealth Checkup",
      description:
        "YOURHEALTH CHECKUP LTD's statement on modern slavery and ethical supply chain practices.",
      path: "/modern-slavery",
    }),
  component: ModernSlaveryPage,
});
