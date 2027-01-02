import "@testing-library/jest-dom/vitest";
import { providerUrlRel } from "@/lib/affiliate/commission-disclosure";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TestProviders } from "@/test/test-providers";
import {
  UniversalTestDetailModal,
  type UniversalTestData,
} from "../UniversalTestCard";
import { trackFunnelEvent } from "@/lib/funnelTracking";

vi.mock("@/lib/funnelTracking", () => ({ trackFunnelEvent: vi.fn() }));

const test: UniversalTestData = {
  id: "t-1",
  provider_id: "medichecks",
  collection_routes: null,
  test_name: "Thyroid Function Blood Test",
  price: 39,
  url: "https://www.medichecks.com/products/thyroid-function-blood-test",
};

describe("UniversalTestDetailModal provider link", () => {
  beforeEach(() => vi.mocked(trackFunnelEvent).mockClear());

  it("records a provider_click funnel event when the provider link is opened", () => {
    render(<UniversalTestDetailModal test={test} onClose={() => {}} />, {
      wrapper: TestProviders,
    });

    const link = screen
      .getAllByRole("link")
      .find((a) => a.getAttribute("href") === test.url);
    expect(link).toBeDefined();
    // The link says it is sponsored only when the provider's links carry a
    // code. No provider has one today.
    expect(link).toHaveAttribute("rel", providerUrlRel(test.url));
    expect(link).toHaveAttribute("rel", "noopener noreferrer");

    fireEvent.click(link!);

    expect(trackFunnelEvent).toHaveBeenCalledTimes(1);
    expect(trackFunnelEvent).toHaveBeenCalledWith("provider_click", {
      provider_id: "medichecks",
      test_id: "t-1",
    });
  });
});
