import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { sitemapEntries } from "@/lib/seo/sitemap";
import SitemapPage from "../SitemapPage";

/** Each of these leads to the pages under it. */
const HUBS = ["/guides/", "/compare/goals/", "/compare/symptoms/"];

// The menus open with a script, so without one this page is the way to the
// rest of the site, and the footer is the way to this page.
it("the site map page names every page of sitemap.xml, and the footer names it", () => {
  const html = renderToStaticMarkup(<SitemapPage />);
  const links = new Set(
    [...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href),
  );
  expect(
    sitemapEntries([])
      .map(({ path }) => path)
      .filter((path) => !HUBS.some((hub) => path.startsWith(hub)))
      .filter((path) => !links.has(path)),
  ).toEqual([]);
  expect(links.has("/sitemap")).toBe(true);
});

it("promises no more than it lists: a provider's own pages are one step on", () => {
  const head = readFileSync("src/routes/sitemap.tsx", "utf8");
  expect(head).not.toMatch(/every page/i);
});
