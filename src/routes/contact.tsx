import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import ContactPage from "@/pages/ContactPage";

export const Route = createFileRoute("/contact")({
  head: () =>
    buildRouteHead({
      title: "Contact YourHealth Checkup",
      description:
        "Get in touch with the YourHealth Checkup team about listings, data corrections, partnerships or general enquiries.",
      path: "/contact",
    }),
  component: ContactPage,
});
