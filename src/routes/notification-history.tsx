import { createFileRoute } from "@tanstack/react-router";
import { buildPrivateRouteHead } from "@/lib/seo/route-head";
import NotificationHistoryPage from "@/pages/NotificationHistoryPage";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";

export const Route = createFileRoute("/notification-history")({
  head: () =>
    buildPrivateRouteHead("Notification history | YourHealth Checkup"),
  component: () => (
    <ProtectedRoute>
      <NotificationHistoryPage />
    </ProtectedRoute>
  ),
});
