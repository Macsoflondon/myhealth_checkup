import { createFileRoute } from "@tanstack/react-router";
import { buildPrivateRouteHead } from "@/lib/seo/route-head";
import AdminRecovery from "@/pages/AdminRecovery";

export const Route = createFileRoute("/admin/recovery")({
  head: () => buildPrivateRouteHead("Recovery | Admin | YourHealth Checkup"),
  component: AdminRecovery,
});
