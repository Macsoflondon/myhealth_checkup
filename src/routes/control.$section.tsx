import { createFileRoute } from "@tanstack/react-router";
import { buildPrivateRouteHead } from "@/lib/seo/route-head";
import ControlPage from "@/pages/ControlPage";
import { AdminRoute } from "@/components/auth/AdminRoute";

export const Route = createFileRoute("/control/$section")({
  head: () => buildPrivateRouteHead("Crux Control | YourHealth Checkup"),
  component: () => (
    <AdminRoute>
      <ControlPage />
    </AdminRoute>
  ),
});
