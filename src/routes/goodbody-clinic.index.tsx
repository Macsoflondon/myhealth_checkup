import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/goodbody-clinic/")({
  beforeLoad: () => {
    throw redirect({
      to: "/provider/$providerId",
      params: { providerId: "goodbody-clinic" },
      statusCode: 301,
    });
  },
});
