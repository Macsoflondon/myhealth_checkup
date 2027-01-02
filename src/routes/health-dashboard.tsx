import { createFileRoute } from "@tanstack/react-router";
import { buildPrivateRouteHead } from "@/lib/seo/route-head";
import HealthDashboardPage from "@/pages/HealthDashboardPage";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";

export const Route = createFileRoute("/health-dashboard")({
  head: () => buildPrivateRouteHead("Health dashboard | YourHealth Checkup"),
  component: () => (
    <ProtectedRoute>
      <HealthDashboardPage />
    </ProtectedRoute>
  ),
});
