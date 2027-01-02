import { createFileRoute } from "@tanstack/react-router";
import { buildPrivateRouteHead } from "@/lib/seo/route-head";
import AdminAuth from "@/pages/AdminAuth";

export const Route = createFileRoute("/admin/login")({
  head: () => buildPrivateRouteHead("Login | Admin | YourHealth Checkup"),
  component: AdminAuth,
});
