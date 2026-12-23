import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * The agreed content plan makes /guides/vitamin-d-test the vitamin D hub, with
 * /tests/vitamins as the wider listing, so this page answers 301 (23/12/2026).
 */
export const Route = createFileRoute("/test/vitamin-d")({
  beforeLoad: ({ location }) => {
    throw redirect({
      href: `/guides/vitamin-d-test${location.searchStr}`,
      replace: true,
      statusCode: 301,
    });
  },
});
