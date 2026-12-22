import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/london-medical-laboratory/")({
  beforeLoad: () => {
    throw redirect({
      to: "/provider/$providerId",
      params: { providerId: "london-medical-laboratory" },
      statusCode: 301,
    });
  },
});
