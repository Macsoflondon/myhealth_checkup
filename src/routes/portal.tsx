import { createFileRoute } from "@tanstack/react-router";
import { buildPrivateRouteHead } from "@/lib/seo/route-head";
import ClientPortal from "@/pages/ClientPortal";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";

export const Route = createFileRoute("/portal")({
  head: () => buildPrivateRouteHead("Client Portal | YourHealth Checkup"),
  component: () => (
    <ProtectedRoute>
      <ClientPortal />
    </ProtectedRoute>
  ),
});
