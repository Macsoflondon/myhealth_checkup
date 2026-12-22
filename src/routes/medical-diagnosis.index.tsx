import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/medical-diagnosis/")({
  beforeLoad: () => {
    throw redirect({
      to: "/provider/$providerId",
      params: { providerId: "medical-diagnosis" },
      statusCode: 301,
    });
  },
});
