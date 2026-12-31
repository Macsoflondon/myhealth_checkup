import { render } from "@testing-library/react";
import { createElement, type ComponentType, type ReactNode } from "react";
import { HelmetProvider } from "react-helmet-async";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/layouts/MainLayout", () => {
  const MainLayout = ({ children }: { children?: ReactNode }) => (
    <>{children}</>
  );
  return { MainLayout, default: MainLayout };
});
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: ReactNode; to?: string }) => (
    <a href={to}>{children}</a>
  ),
}));

import FerritinVsIron from "@/pages/FerritinVsIronComparisonGuidePage";
import CostGuide from "@/pages/PrivateBloodTestCostGuidePage";

/**
 * Until 31/12/2026 both guides typed a table of provider prices. Medichecks'
 * ferritin test cost 39 and the page said 29, Randox Everyman cost 416 and the
 * page said 295, and one provider in the table is not one we list. A price on
 * a page comes from the catalogue.
 */
describe.each([
  ["ferritin and iron", FerritinVsIron],
  ["private blood test cost", CostGuide],
] as [string, ComponentType][])("the %s guide", (_name, Page) => {
  it("types no price and names no provider we do not list", () => {
    const { container } = render(
      <HelmetProvider>{createElement(Page)}</HelmetProvider>,
    );
    const said = `${container.textContent} ${document.head.innerHTML}`;
    expect(said).not.toMatch(/£\s*\d/);
    expect(said).not.toContain("Bluecrest");
    // It sends the reader to the listed prices instead.
    const links = [...container.querySelectorAll("a")].map((a) =>
      a.getAttribute("href"),
    );
    expect(links.some((to) => /^\/(?:tests?|search)\b/.test(to ?? ""))).toBe(
      true,
    );
  });
});
