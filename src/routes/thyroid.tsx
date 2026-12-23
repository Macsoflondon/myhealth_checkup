import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * /thyroid listed the same tests as /tests/thyroid. The agreed content plan
 * keeps /tests/thyroid as the listing and /guides/thyroid-test as the hub, so
 * this address answers 301 (23/12/2026). The query string carries over.
 */
export const Route = createFileRoute("/thyroid")({
  beforeLoad: ({ location }) => {
    throw redirect({
      href: `/tests/thyroid${location.searchStr}`,
      replace: true,
      statusCode: 301,
    });
  },
});
