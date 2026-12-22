import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/security")({
  beforeLoad: () => {
    throw redirect({ to: "/trust", replace: true, statusCode: 301 });
  },
});
