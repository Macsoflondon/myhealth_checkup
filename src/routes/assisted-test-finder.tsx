import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * /assisted-test-finder rendered the same page as /find-test. The finder keeps
 * /find-test, which /quiz and the homepage already point to, and this address
 * answers 301 (23/12/2026). The query string carries over.
 */
export const Route = createFileRoute("/assisted-test-finder")({
  beforeLoad: ({ location }) => {
    throw redirect({
      href: `/find-test${location.searchStr}`,
      replace: true,
      statusCode: 301,
    });
  },
});
