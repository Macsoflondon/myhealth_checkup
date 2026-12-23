import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * The agreed content plan merges this article into the testosterone guide.
 * Its questions on total and free testosterone, SHBG and retesting now sit in
 * the guide's FAQs, so this address answers 301 (23/12/2026).
 */
export const Route = createFileRoute("/blog/total-vs-free-testosterone")({
  beforeLoad: ({ location }) => {
    throw redirect({
      href: `/guides/testosterone-test${location.searchStr}`,
      replace: true,
      statusCode: 301,
    });
  },
});
