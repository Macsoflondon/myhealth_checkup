import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import type { ComponentType, ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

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
vi.mock("@/components/sections/QuizCTABanner", () => ({ default: () => null }));

import {
  FERRITIN_GROUPS,
  costGuideFaqs,
  ferritinGuideFaqs,
  type GuideFaq,
} from "@/data/priceGuideContent";
import type { RouteOffer } from "@/lib/collection-routes";
import FerritinGuide from "@/pages/FerritinVsIronComparisonGuidePage";
import CostGuide from "@/pages/PrivateBloodTestCostGuidePage";
import { Route as FerritinRoute } from "@/routes/blog.ferritin-vs-iron-comparison-guide";
import { Route as CostRoute } from "@/routes/blog.private-blood-test-cost-guide";
import {
  bloodTestsHubQueryOptions,
  ferritinPricesQueryOptions,
  summariseHub,
  type BloodTestsHub,
  type HubViewRow,
} from "@/services/blood-tests-hub";
import { seededQueryClient } from "@/test/test-providers";

afterEach(cleanup);

/**
 * Until 31/12/2026 both guides typed a table of provider prices. Medichecks'
 * ferritin test cost 39 and the page said 29, Randox Everyman 416 and the page
 * said 295, and one provider in the table is not one we list. Every figure now
 * comes from the listing, on the page and in its FAQ data.
 */
const listed = (
  id: string,
  provider_id: string,
  test_name: string,
  price: number,
  biomarker_count: number,
): HubViewRow => ({
  id,
  provider_id,
  test_name,
  price,
  collection_routes: [
    {
      route: "home_kit",
      label: "At-home finger-prick kit",
      cost: "included",
      fee: 0,
      total: price,
    } satisfies RouteOffer,
  ],
  collection_fee_note: null,
  biomarker_count,
  turnaround_days_text: "2 working days",
  sample_type: "finger_prick",
  url: `https://example.test/${id}`,
  price_checked_at: "2026-12-31T06:00:00Z",
});

const ferritinRows = (price: number) => [
  listed("f1", "medichecks", "Ferritin Blood Test", price, 1),
  listed("f2", "clinilabs", "Ferritin Blood Test", 665, 1),
  listed("i1", "medichecks", "Iron Blood Test", 649, 5),
  listed("i2", "goodbody-clinic", "Iron Blood Test", 652, 4),
  listed("i3", "randox", "Iron Overload Blood Test", 1, 5),
];
const hubRows = (price: number) => [
  listed("t1", "medichecks", "Thyroid Function", price, 3),
  listed("t2", "clinilabs", "Thyroid Function", 665, 3),
];

interface Guide {
  Page: ComponentType;
  query: typeof ferritinPricesQueryOptions | typeof bloodTestsHubQueryOptions;
  route: typeof FerritinRoute | typeof CostRoute;
  tables: (price: number) => BloodTestsHub;
  faqs: (tables: BloodTestsHub | null) => GuideFaq[];
  files: string[];
}
const GUIDES: [string, Guide][] = [
  [
    "ferritin and iron",
    {
      Page: FerritinGuide,
      query: ferritinPricesQueryOptions,
      route: FerritinRoute,
      tables: (price) => summariseHub(ferritinRows(price), [], FERRITIN_GROUPS),
      faqs: ferritinGuideFaqs,
      files: [
        "src/pages/FerritinVsIronComparisonGuidePage.tsx",
        "src/routes/blog.ferritin-vs-iron-comparison-guide.tsx",
      ],
    },
  ],
  [
    "private blood test cost",
    {
      Page: CostGuide,
      query: bloodTestsHubQueryOptions,
      route: CostRoute,
      tables: (price) => summariseHub(hubRows(price), []),
      faqs: costGuideFaqs,
      files: [
        "src/pages/PrivateBloodTestCostGuidePage.tsx",
        "src/routes/blog.private-blood-test-cost-guide.tsx",
      ],
    },
  ],
];

describe.each(GUIDES)("the %s guide", (_name, guide) => {
  const client = (price: number | null) => {
    const queries = seededQueryClient();
    if (price !== null)
      queries.setQueryData<BloodTestsHub>(
        guide.query.queryKey as readonly unknown[],
        guide.tables(price),
      );
    return queries;
  };
  const page = (queries: ReturnType<typeof client>) => (
    <QueryClientProvider client={queries}>
      <guide.Page />
    </QueryClientProvider>
  );

  it("shows the listing's figure in its table and answers, and follows it", () => {
    for (const price of [641, 643]) {
      const text = render(page(client(price))).container.textContent ?? "";
      const quoted = guide
        .faqs(guide.tables(price))
        .filter((faq) => faq.a.includes(`£${price} `)).length;
      expect(quoted).toBeGreaterThan(0);
      // Once in the table, and once in each answer that quotes it.
      expect(text.split(`£${price}`).length - 1).toBe(1 + quoted);
      expect(text).toContain("Medichecks");
      expect(text).toContain("At-home kit");
      cleanup();
    }
  });

  it("says a failed read failed and shows no table and no figure", () => {
    const html = renderToString(page(client(null)));
    expect(html).toContain("We could not load the prices.");
    expect(html).not.toContain("<caption");
    expect(html).not.toMatch(/£\s*\d/);
  });

  it("sends the same words from the server as the loaded page shows", async () => {
    const queries = client(641);
    const box = document.createElement("div");
    box.innerHTML = renderToString(page(queries));
    const sent = box.textContent;
    expect(sent).toContain("£641");
    document.body.append(box);
    await act(async () => {
      render(page(queries), { container: box, hydrate: true });
    });
    expect(box.textContent).toBe(sent);
    box.remove();
  });

  it("gives search engines the questions the page shows", async () => {
    const queries = client(641);
    const options = guide.route.options as unknown as {
      loader: (input: object) => Promise<{ faqs: GuideFaq[] }>;
      head: (input: object) => { scripts: { children: string }[] };
    };
    const loaderData = await options.loader({
      context: { queryClient: queries },
    });
    expect(loaderData.faqs).toEqual(guide.faqs(guide.tables(641)));
    const graphs = options
      .head({ loaderData })
      .scripts.map((script) => JSON.parse(script.children));
    const faq = graphs.find((graph) => graph["@type"] === "FAQPage");
    const text = render(page(queries)).container.textContent;
    for (const question of faq.mainEntity) {
      expect(text).toContain(question.name);
      expect(text).toContain(question.acceptedAnswer.text);
    }
    expect(JSON.stringify(faq)).toContain("£641");
  });

  it("keeps the page when the loader's read fails", async () => {
    const options = guide.route.options as unknown as {
      loader: (input: object) => Promise<{ faqs: GuideFaq[] }>;
    };
    const { faqs } = await options.loader({
      context: {
        queryClient: {
          ensureQueryData: () => Promise.reject(new Error("down")),
        },
      },
    });
    expect(JSON.stringify(faqs)).not.toMatch(/£/);
  });

  it("types no figure and names no provider we do not list", () => {
    for (const file of [...guide.files, "src/data/priceGuideContent.ts"]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/£\s*\d/);
      expect(source, file).not.toMatch(/Bluecrest|Thriva/);
    }
  });
});

it("does not rank an iron overload test among iron panels", () => {
  const panel = summariseHub(ferritinRows(641), [], FERRITIN_GROUPS).groups[1];
  expect(panel!.rows.map((row) => row.id)).toEqual(["i1", "i2"]);
});
