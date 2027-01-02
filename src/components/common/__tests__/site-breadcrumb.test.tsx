import { render, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { expect, it, vi } from "vitest";
import { getCompareHeader } from "@/data/compareCategoryBenefits";

const address = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("@/lib/router-compat", () => ({
  useLocation: () => address,
  useSearchParams: () => [new URLSearchParams()],
}));
import SiteBreadcrumb from "../SiteBreadcrumb";

it.each([
  // Every object has a "constructor": the label was a function, not words.
  ["/constructor", "Constructor"],
  // A broken escape stopped the whole page.
  ["/tests/%E0%A4%A", "%E0%A4%A"],
  ["/tests/%3C%2Fscript%3E", "</script>"],
])("names the last step of %s in words", async (pathname, label) => {
  address.pathname = pathname;
  render(
    <HelmetProvider>
      <SiteBreadcrumb />
    </HelmetProvider>,
  );
  await waitFor(() => {
    const text = document.head.querySelector(
      'script[type="application/ld+json"]',
    )?.textContent;
    expect(text).not.toContain("</script>");
    expect(JSON.parse(text ?? "{}").itemListElement?.at(-1)?.name).toBe(label);
  });
});

it("a category no list holds has words for a heading", () => {
  expect(getCompareHeader("constructor").title).toBe("Constructor blood tests");
});
