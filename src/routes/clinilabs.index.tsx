import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/clinilabs/")({
  beforeLoad: () => {
    throw redirect({
      to: "/provider/$providerId",
      params: { providerId: "clinilabs" },
      statusCode: 301,
    });
  },
});
