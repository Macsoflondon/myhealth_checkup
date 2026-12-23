import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/london-health-company/")({
  beforeLoad: () => {
    throw redirect({
      to: "/provider/$providerId",
      params: { providerId: "london-health-company" },
      statusCode: 301,
    });
  },
});
