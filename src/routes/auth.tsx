import { createFileRoute } from "@tanstack/react-router";
import { buildPrivateRouteHead } from "@/lib/seo/route-head";
import MemberAccountsPage from "@/pages/MemberAccountsPage";

// Public member sign-in is withdrawn, so this address says so. It used to send
// every visitor to the admin sign-in page.
export const Route = createFileRoute("/auth")({
  head: () => buildPrivateRouteHead("Member accounts | YourHealth Checkup"),
  component: MemberAccountsPage,
});
