import { createFileRoute } from "@tanstack/react-router";
import { buildPrivateRouteHead } from "@/lib/seo/route-head";
import OAuthConsent from "@/pages/OAuthConsent";

export const Route = createFileRoute("/.lovable/oauth/consent")({
  head: () => buildPrivateRouteHead("Authorise Access | YourHealth Checkup"),
  component: OAuthConsent,
});
