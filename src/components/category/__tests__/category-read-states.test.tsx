import "@testing-library/jest-dom/vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Shield } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/components/sections/CategoryPageBottom", () => ({
  default: () => null,
}));
vi.mock("../CategoryStandardHero", () => ({
  CategoryStandardHero: () => null,
}));
vi.mock("../SubcategoryChips", () => ({ SubcategoryChips: () => null }));
vi.mock("react-helmet-async", () => ({ Helmet: () => null }));
vi.mock("@/lib/router-compat", () => ({
  useSearchParams: () => [new URLSearchParams()],
  Link: ({ to, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props} />
  ),
}));
const query = () => ({
  queryKey: ["category"],
  queryFn: read as () => Promise<never[]>,
});
vi.mock("@/services/category-catalogue", () => ({
  categoryTestsQueryOptions: () => query(),
}));
vi.mock("@/services/mapped-category-catalogue", () => ({
  mappedCategoryTestsQueryOptions: () => query(),
}));

import type { MappedCategoryDef } from "@/config/mappedCategories";
import { seededQueryClient } from "@/test/test-providers";
import { DbCategoryPage } from "../DbCategoryPage";
import { MappedCategoryPage } from "../MappedCategoryPage";

const benefit = { icon: Shield, title: "t", description: "d" };
const page: Omit<ComponentProps<typeof DbCategoryPage>, "canonicalCategory"> = {
  seoTitle: "t",
  seoDescription: "d",
  canonicalUrl: "https://example.com/tests/thyroid",
  headline: "h",
  subtitle: "s",
  benefitsTitle: "b",
  benefits: [benefit, benefit, benefit],
  breadcrumbs: [],
};
const category = {
  slug: "s",
  badgeColor: "#000",
} as unknown as MappedCategoryDef;

beforeEach(() => read.mockReset());
afterEach(cleanup);

describe.each([
  [
    "a category",
    <DbCategoryPage key="d" {...page} canonicalCategory="thyroid" />,
  ],
  [
    "a mapped category",
    <MappedCategoryPage key="m" {...page} category={category} />,
  ],
])("%s page", (_name, element) => {
  const show = () =>
    render(
      <QueryClientProvider client={seededQueryClient()}>
        {element}
      </QueryClientProvider>,
    );

  it("says a failed read failed, and reads again when asked", async () => {
    read.mockRejectedValueOnce(new Error("down")).mockResolvedValue([]);
    show();
    expect(screen.getByRole("status")).toHaveTextContent("Loading tests");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load these tests.",
    );
    expect(screen.queryByText(/We list no tests/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("We list no tests here at the moment."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("points an empty list somewhere real, not at a search box it lacks", async () => {
    read.mockResolvedValue([]);
    show();
    await screen.findByText("We list no tests here at the moment.");
    expect(
      screen.getByRole("link", { name: "Browse all tests" }),
    ).toHaveAttribute("href", "/compare");
    expect(document.body.textContent).not.toMatch(/search term|filter/i);
  });
});
