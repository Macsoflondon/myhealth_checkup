import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const { sibling } = vi.hoisted(() => ({
  sibling: { on: false },
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: "/", search: "" }),
}));
vi.mock("@/lib/viewPricing", () => ({
  priceRows: async (rows: object[]) =>
    rows.map((row) => ({ ...row, collection_routes: [] })),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: queryStub((table, calls) => {
      if (!sibling.on) return { data: [], error: null };
      if (table === "comparison_test_groups")
        return calls.some(([method]) => method === "maybeSingle")
          ? { data: { group_key: "g" }, error: null }
          : { data: [{ provider_test_id: "s-1" }], error: null };
      if (table === "provider_tests")
        return {
          data: [
            {
              id: "s-1",
              provider_id: "medichecks",
              price: 40,
              url: "https://other.example/products/a",
            },
          ],
          error: null,
        };
      return { data: [], error: null };
    }).from,
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => undefined } },
      }),
    },
  },
}));

import ProviderTestDetailTemplate, {
  type ProviderTestData,
} from "@/components/templates/ProviderTestDetailTemplate";
import { getProviderConfig } from "@/constants/providerTestPageConfig";
import { TestProviders } from "@/test/test-providers";
import { canBookDirect } from "@/lib/booking-link-state";
import { layOutDescription } from "@/lib/provider-description";

/** A listed row whose provider states nothing beyond a name and a price. */
const silent: ProviderTestData = {
  id: "t-1",
  test_name: "Gut Microbiome Test",
  category: "General health",
  description: "",
  url: "https://provider.example/products/gut",
  price: 50,
  collection_routes: [],
  biomarkers_list: null,
  biomarker_count: null,
  sample_type: null,
  turnaround_days_text: null,
  turnaround_raw: null,
  original_price: null,
  discount_percentage: null,
  gp_review_included: null,
  clinical_review_type: null,
  clinical_review_fee: null,
};

const page = (over: Partial<ProviderTestData> = {}, soldOut: string[] = []) => {
  const view = render(
    <TestProviders soldOut={soldOut}>
      <ProviderTestDetailTemplate
        test={{ ...silent, ...over }}
        providerConfig={getProviderConfig("clinilabs")!}
        isLoading={false}
      />
    </TestProviders>,
  );
  return view.container.querySelector(".min-h-screen") as HTMLElement;
};
const isProvider = (href: string) => {
  const { protocol, hostname } = new URL(href);
  return protocol === "https:" && hostname === "provider.example";
};
const bookingLinks = (body: HTMLElement) =>
  [...body.querySelectorAll<HTMLAnchorElement>("a[href]")].filter((link) =>
    isProvider(link.href),
  );

beforeEach(() => {
  sibling.on = false;
});

describe("a fact the provider does not state", () => {
  it("reads Not stated or is absent, never a default", () => {
    const body = page();
    const text = body.textContent ?? "";
    expect(text).toContain("Turnaround TimeNot stated");
    expect(text).toContain("Sample TypeNot stated");
    expect(text).toContain("BiomarkersNot stated by provider");
    expect(text).not.toMatch(
      /Clinical review|Biomarkers tested|, was|OFF|blood test|venous|working days|0 biomarkers/i,
    );
  });

  it("shows a review, a was price and a discount only when the row holds them", () => {
    const text =
      page({
        gp_review_included: true,
        original_price: 80,
        discount_percentage: 37,
      }).textContent ?? "";
    expect(text).toContain("Clinical review included");
    expect(text).toContain("Test price £50.00, was £80.00");
    expect(text).toContain("37% OFF");
  });

  it("shows no was price that is not above the price, and no 0% badge", () => {
    for (const original_price of [50, 49, 0])
      expect(
        page({ original_price, discount_percentage: 10 }).textContent,
      ).not.toMatch(/, was|OFF/);
    const text =
      page({ original_price: 50.1, discount_percentage: 0 }).textContent ?? "";
    expect(text).toContain("was £50.10");
    expect(text).not.toMatch(/OFF|£50\.100/);
  });

  it.each([null, 0])("says a price of %s is not stated", (price) => {
    const body = page({ price, original_price: 80 });
    expect(body.textContent).toContain("Price not stated");
    expect(body.textContent).not.toMatch(/£0|£80|, was|General health0/);
  });

  it("gives the number the provider states when it lists fewer names", () => {
    const text =
      page({ biomarkers_list: ["HPV 16", "HPV 18"], biomarker_count: 24 })
        .textContent ?? "";
    expect(text).toContain("Biomarkers tested: 2 of the 24");
    expect(text).toContain("Biomarkers24 biomarkers");
  });
});

describe("the booking links of a test page", () => {
  it("are one link: the same address, marked as paid", async () => {
    sibling.on = true;
    const body = page();
    await waitFor(() =>
      expect(body.textContent).toContain("Compare prices for"),
    );
    const links = bookingLinks(body);
    // The booking card, the last card, and the table's two layouts.
    expect(links).toHaveLength(4);
    for (const link of links) {
      expect(link.rel).toBe("noopener noreferrer sponsored");
      expect(link.target).toBe("_blank");
      expect(link.dataset["affiliatePlacement"]).toBeTruthy();
      expect(link.href).toContain("utm_source=myhealthcheckup");
      expect(link.href).toContain("provider_id=clinilabs");
    }
  });

  it("are all absent when our last check of the link failed", async () => {
    sibling.on = true;
    const body = page({ url_verified: false });
    await waitFor(() =>
      expect(body.textContent).toContain("Compare prices for"),
    );
    expect(bookingLinks(body)).toHaveLength(0);
    // The commission note stands beside the other provider's link only.
    const table =
      within(body).getByText(/Compare prices for/).parentElement!
        .parentElement!;
    const notes = (element: HTMLElement) =>
      element.textContent?.match(/may earn a commission/g)?.length ?? 0;
    expect(notes(body)).toBe(notes(table));
  });

  it("are all absent when the test is sold out", async () => {
    sibling.on = true;
    const body = page({}, ["t-1"]);
    await waitFor(() =>
      expect(body.textContent).toContain("Compare prices for"),
    );
    expect(bookingLinks(body)).toHaveLength(0);
    expect(body.textContent).toContain("Sold out at the provider");
  });

  it("need a whole address", () => {
    for (const url of [
      "",
      "#",
      "null",
      "/products/a",
      "javascript:alert(1)",
      "https://shop.example/products/",
      "https://shop.example/products/undefined",
    ])
      expect(canBookDirect(url, null), url).toBe(false);
    for (const url of [
      "https://shop.example/products/nullipara-screen",
      "https://shop.example/a?x=null",
      "http://shop.example",
    ])
      expect(canBookDirect(url, null), url).toBe(true);
  });
});

describe("the words on a test page", () => {
  it("claims nothing about what the test can do", () => {
    const text =
      page({ symptoms: ["Tiredness"], conditions: ["Anaemia"] }).textContent ??
      "";
    expect(text).toContain("Symptoms the provider lists");
    expect(text).toContain("Conditions the provider lists");
    expect(text).not.toMatch(/Can Detect|Addresses|take control|\u2014/);
  });

  it("keeps every word of a long description, the opening first", () => {
    const words = `${"One sentence about the test. ".repeat(60)}Key facts Price: £69.`;
    const { lead, rest } = layOutDescription(words);
    expect(lead!.length).toBeLessThanOrEqual(500);
    expect([lead, ...rest].join(" ")).toBe(words);
    expect(layOutDescription("a\n\n b\r\nc")).toEqual({
      lead: "a",
      rest: ["b", "c"],
    });
    for (const empty of [null, undefined, "", " \n "])
      expect(layOutDescription(empty)).toEqual({ lead: null, rest: [] });

    const body = page({ description: words });
    const more = within(body)
      .getByText(/Read the rest of/)
      .closest("details")!;
    expect(more).not.toHaveAttribute("open");
    expect(more.textContent).toContain("Key facts");
    expect(screen.getAllByText(/^One sentence/)[0]!.textContent).toBe(lead);
  });
});
