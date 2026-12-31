import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TestDetailsMap } from "@/hooks/queries/useTestDetailsByIds";

const { details, tests } = vi.hoisted(() => ({
  details: { current: {} as TestDetailsMap },
  tests: [
    "Anti-M\u00fcllerian Hormone Test",
    "TruCheck\u2122 - Early Cancer Screening",
  ].map((test_name, i) => ({
    id: `t-${i}`,
    test_name,
    provider_id: "goodbody-clinic",
    provider_name: "Goodbody Clinic",
    price: 50,
    biomarker_count: 2,
    category: "fertility",
    turnaround_time: "",
    sample_type: "venous",
    url: "https://example.com",
    collection_routes: [],
  })),
}));
vi.mock("@/hooks/queries/use-homepage-test-showcase", () => ({
  useHomepagePopularShowcase: () => ({ data: tests, isLoading: false }),
}));
vi.mock("@/hooks/queries/useTestDetailsByIds", () => ({
  useTestDetailsByIds: () => details.current,
}));
vi.mock("@/lib/router-compat", () => ({ useNavigate: () => vi.fn() }));

import { TestProviders } from "@/test/test-providers";
import DreamHealthShowcase from "../DreamHealthShowcase";

const LONG =
  "Protein electrophoresis with immunofixation of the serum globulins";
const show = () => render(<DreamHealthShowcase />, { wrapper: TestProviders });

beforeEach(() => {
  details.current = {};
});
afterEach(cleanup);

describe("the home page strip of tests", () => {
  it("has one stop for each test and hides the copies that make the loop", () => {
    const { container } = show();
    const strip = container.querySelector(".performance-marquee")!;
    const buttons = [...strip.querySelectorAll("button")];
    expect(buttons).toHaveLength(8);
    expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(2);
    expect(
      buttons.filter((b) => b.getAttribute("aria-hidden") === "true"),
    ).toHaveLength(6);
  });

  it("names a test whole, past its first hyphen", () => {
    show();
    for (const { test_name } of tests)
      expect(
        screen.getByRole("button", { name: `View details of ${test_name}` }),
      ).toBeInTheDocument();
  });

  it("opens the card's own dialog, with every biomarker name", () => {
    details.current = {
      "t-0": { description: "Provider words.", biomarkersList: ["AMH", LONG] },
    };
    show();
    fireEvent.click(
      screen.getByRole("button", { name: /^View details of Anti/ }),
    );
    const dialog = screen.getByRole("dialog", { name: tests[0]!.test_name });
    expect(dialog).toHaveTextContent(LONG);
    expect(dialog).not.toHaveTextContent(/showing \d+ of/);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("shows no words in the description's place until the provider's arrive", () => {
    const { rerender, container } = show();
    expect(container).not.toHaveTextContent(/is a private|From the listing/);
    details.current = {
      "t-0": { description: "Provider words.", biomarkersList: [] },
      "t-1": { description: null, biomarkersList: [] },
    };
    rerender(<DreamHealthShowcase />);
    expect(container).toHaveTextContent("Provider words.");
    // A test whose provider gives no words shows ours, marked as ours.
    expect(container).toHaveTextContent(/From the listing: TruCheck\u2122/);
  });
});
