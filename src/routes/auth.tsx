import { createFileRoute, redirect } from "@tanstack/react-router";
import { buildPrivateRouteHead } from "@/lib/seo/route-head";
export const Route = createFileRoute("/auth")({
  head: () => buildPrivateRouteHead("Sign in | YourHealth Checkup"),
  beforeLoad: () => {
    throw redirect({ to: "/admin/login", replace: true });
  },
});
