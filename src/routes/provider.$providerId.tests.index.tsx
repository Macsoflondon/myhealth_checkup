import { createFileRoute, redirect } from "@tanstack/react-router";
import { normalizeProviderId } from "@/constants/providers";

export const Route = createFileRoute("/provider/$providerId/tests/")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/provider/$providerId",
      params: { providerId: normalizeProviderId(params.providerId) },
      search: true,
      replace: true,
      statusCode: 301,
    });
  },
});
