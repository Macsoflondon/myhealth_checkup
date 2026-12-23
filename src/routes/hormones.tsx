import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * /hormones listed the same tests as /tests/hormones. The agreed content plan
 * keeps /tests/hormones, so this address answers 301 (23/12/2026). The query
 * string carries over.
 */
export const Route = createFileRoute("/hormones")({
  beforeLoad: ({ location }) => {
    throw redirect({
      href: `/tests/hormones${location.searchStr}`,
      replace: true,
      statusCode: 301,
    });
  },
});
