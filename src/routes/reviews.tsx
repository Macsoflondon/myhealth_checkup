import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Withdrawn 22/12/2026. The page showed hard-coded quotes as "verified"
 * provider reviews, with fixed "helpful" counts and invented summary figures
 * (recommendation rate, average rating). The site holds no reviews and
 * verifies no purchases, so none of that could stand under the DMCC Act
 * 2024 and CMA guidance on consumer reviews.
 *
 * The redirect is temporary (307), so the address can carry a real review
 * page later: one that shows reviews collected from real visitors, says how
 * they were collected and checked, and computes any summary from them.
 */
export const Route = createFileRoute("/reviews")({
  beforeLoad: () => {
    throw redirect({ to: "/trusted-providers", replace: true });
  },
});
