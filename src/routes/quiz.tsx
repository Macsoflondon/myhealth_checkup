import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/quiz")({
  beforeLoad: () => {
    throw redirect({ to: "/find-test", replace: true, statusCode: 301 });
  },
});
