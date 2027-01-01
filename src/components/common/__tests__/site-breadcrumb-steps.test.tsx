import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

const at = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("@/lib/router-compat", () => ({
  useLocation: () => at,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
}));
vi.mock("react-helmet-async", () => ({
  Helmet: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));

import SiteBreadcrumb from "../SiteBreadcrumb";

/** Every address the router has a page for, without a closing slash. */
const pages = new Set(
  [
    ...readFileSync("src/routeTree.gen.ts", "utf8").matchAll(
      /^ {2}'(\/[^']*)': typeof/gm,
    ),
  ].map((found) => found[1]!.replace(/\/$/, "")),
);

afterEach(cleanup);

// The pages in the shared layout that sit below another address.
it.each([
  "/tests/blood-tests",
  "/category/allergy",
  "/compare/goals/longevity",
  "/compare/symptoms/fatigue",
  "/guides/thyroid-test",
  "/blog/testosterone-levels-by-age",
])("each step of the trail to %s is a page", (pathname) => {
  at.pathname = pathname;
  const { container } = render(<SiteBreadcrumb />);
  const data = JSON.parse(container.querySelector("script")!.textContent!);
  const steps = (data.itemListElement as { item: string }[])
    .map(({ item }) => new URL(item).pathname.replace(/\/$/, ""))
    // Home, and the page itself.
    .slice(1, -1);
  expect(steps.length).toBeGreaterThan(0);
  expect(steps.filter((step) => !pages.has(step))).toEqual([]);
});
