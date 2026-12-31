import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/router-compat", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ to, ...props }: { to: string }) => <a href={to} {...props} />,
}));
vi.mock("@/hooks/queries/use-homepage-test-showcase", () => ({
  useHomepagePopularShowcase: () => ({ data: [], isLoading: false }),
}));
vi.mock("@/hooks/queries/use-featured-kits", () => ({
  useFeaturedKits: () => ({ data: undefined }),
}));

import {
  UniversalTestCard,
  UniversalTestDetailModal,
  type UniversalTestData,
} from "@/components/cards/UniversalTestCard";
import CallToAction from "@/components/sections/CallToAction";
import DreamHealthShowcase from "@/components/sections/DreamHealthShowcase";
import FeaturedPartnerWheel from "@/components/sections/FeaturedPartnerWheel";
import TestCategoriesSection from "@/components/sections/TestCategoriesSection";
import { compareStore } from "@/stores/compareStore";
import { lowContrastText } from "@/test/contrast-audit";
import { TestProviders } from "@/test/test-providers";

/** Every small text on the home page's cards and strips reads at 4.5:1. */
const card = (over: Partial<UniversalTestData> = {}): UniversalTestData => ({
  id: "c",
  provider_id: "medichecks",
  test_name: "Ferritin Blood Test",
  price: 39,
  collection_routes: null,
  category: "Thyroid",
  description: "Words.",
  is_popular: true,
  symptoms: ["Tiredness"],
  who_should_test: "Adults.",
  biomarkers_list: ["Ferritin"],
  biomarker_count: 1,
  turnaround_days_text: "2 days",
  url: "https://example.com",
  ...over,
});
const NAVY = [8, 17, 41] as const;

afterEach(() => {
  cleanup();
  compareStore.clear();
});

describe("text contrast", () => {
  it.each([
    "Thyroid",
    "Fertility",
    "Men's Health",
    "Women's Health",
    "Sports & Fitness",
    "Cancer Screening",
    "Sexual Health",
  ])("a card about %s", (category) => {
    const { container } = render(
      <UniversalTestCard test={card({ category })} />,
      {
        wrapper: TestProviders,
      },
    );
    expect(lowContrastText(container)).toEqual([]);
  });

  it("the details, before and after the test is in the compare list", () => {
    render(
      <UniversalTestDetailModal test={card()} onClose={() => undefined} />,
      { wrapper: TestProviders },
    );
    const dialog = screen.getByRole("dialog");
    expect(lowContrastText(dialog)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "+ Compare" }));
    expect(dialog.textContent).toContain("In Compare");
    expect(lowContrastText(dialog)).toEqual([]);
  });

  it("the strip of kits and its dialog", () => {
    const { container } = render(<FeaturedPartnerWheel />, {
      wrapper: TestProviders,
    });
    // The drawn kit box is a picture of the product, with its name below it.
    const names = screen
      .getAllByRole("button", { name: /^View details of/ })
      .map((b) =>
        b.getAttribute("aria-label")!.replace("View details of ", ""),
      );
    const drawn = (line: string) => names.some((name) => line.endsWith(name));
    expect(
      lowContrastText(container.querySelector("section")!).filter(
        (line) => !drawn(line),
      ),
    ).toEqual([]);
    fireEvent.click(
      screen.getByRole("button", { name: "View details of Premium Complete" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(lowContrastText(dialog).filter((line) => !drawn(line))).toEqual([]);
  });

  it("the category tiles, the strip of tests and the call to action", () => {
    const { container } = render(
      <>
        <DreamHealthShowcase />
        <CallToAction />
      </>,
      { wrapper: TestProviders },
    );
    expect(lowContrastText(container)).toEqual([]);
    cleanup();
    // Text on a photograph under a navy layer.
    const tiles = render(<TestCategoriesSection />);
    expect(
      lowContrastText(tiles.container.querySelector(".grid")!, NAVY),
    ).toEqual([]);
  });
});
