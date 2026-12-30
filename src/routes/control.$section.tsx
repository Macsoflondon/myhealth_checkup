import { createFileRoute } from "@tanstack/react-router";
import { buildPrivateRouteHead } from "@/lib/seo/route-head";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";
import { AdminRoute } from "@/components/auth/AdminRoute";

const ControlPage = lazy(() => import("@/pages/ControlPage"));

export const Route = createFileRoute("/control/$section")({
  head: () => buildPrivateRouteHead("Crux Control | YourHealth Checkup"),
  component: () => (
    <AdminRoute>
      <ControlPage />
    </AdminRoute>
  ),
});
