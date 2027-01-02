import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: ReactNode; to?: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: "/", search: "" }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: queryStub(() => ({ data: [], error: null })).from,
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => undefined } },
      }),
    },
  },
}));
const review = vi.hoisted(() => ({
  answer: (() => new Promise(() => {})) as () => Promise<unknown>,
}));
vi.mock("@/services/review-facts", async (load) => ({
  ...(await load<object>()),
  fetchReviewFacts: () => review.answer(),
}));

import { EnhancedComparisonTable } from "@/components/compare/EnhancedComparisonTable";
import { ProviderComparisonTable } from "@/components/compare/ProviderComparisonTable";
import ProviderTestDetailTemplate, {
  type ProviderTestData,
} from "@/components/templates/ProviderTestDetailTemplate";
import { UniversalTestDetailModal } from "@/components/cards/UniversalTestCard";
import { getProviderConfig } from "@/constants/providerTestPageConfig";
import { transformRawTestToEnhanced } from "@/hooks/useEnhancedComparison";
import { fromProviderTest } from "@/lib/universalTestAdapter";
import { testBiomarkerChipsQuery } from "@/services/BiomarkerLibraryService";
import { TestDataTransformer } from "@/services/transformers/testDataTransformer";
import { listedRow, type ListedRow } from "@/test/hard-rows";
import { seededQueryClient, TestProviders } from "@/test/test-providers";

const page = (row: ListedRow, over: Partial<ProviderTestData> = {}) => (
  <ProviderTestDetailTemplate
    test={{ ...row, ...over } as unknown as ProviderTestData}
    providerConfig={getProviderConfig("clinilabs")!}
    isLoading={false}
  />
);
const sideBySide = (row: ListedRow) => (
  <EnhancedComparisonTable
    result={{
      tests: [transformRawTestToEnhanced(row as never)],
      bestValue: null,
      fastestResults: null,
      mostComprehensive: null,
      biomarkerOverlap: [],
      uniqueBiomarkers: {},
    }}
    onRemoveTest={() => undefined}
    onBookTest={() => undefined}
  />
);
/** What the side-by-side table says beside "Clinical review". */
const reviewCell = () =>
  screen.getByText("Clinical review").parentElement?.textContent;

afterEach(cleanup);

describe("a clinician's review in the side-by-side table", () => {
  const show = (answer: () => Promise<unknown>) => {
    review.answer = answer;
    const row = listedRow({ biomarker_count: 5 });
    render(<TestProviders>{sideBySide(row)}</TestProviders>);
    return row;
  };

  it("is being checked while the read runs, and not loaded when it fails", async () => {
    show(() => new Promise(() => {}));
    expect(reviewCell()).toContain("Checking");
    expect(reviewCell()).not.toMatch(/not stated|included/i);
    cleanup();
    show(() => Promise.reject(new Error("down")));
    await vi.waitFor(() => expect(reviewCell()).toContain("Not loaded"));
    expect(reviewCell()).not.toMatch(/not stated|included/i);
  });

  it("is not stated, never refused, when the row says nothing", async () => {
    show(async () => ({}));
    await vi.waitFor(() => expect(reviewCell()).toContain("Not stated"));
    expect(reviewCell()).not.toContain("Not included");
  });
});

it("no surface turns a review the page does not state into none, or into one", async () => {
  review.answer = async () => ({});
  const row = listedRow({ provider_id: "medichecks", biomarker_count: 5 });
  const surfaces: ReactElement[] = [
    page(row, { gp_review_included: null, clinical_review_type: null }),
    <ProviderComparisonTable
      key="c"
      tests={[TestDataTransformer.transformSingle(row as never)!]}
    />,
    <UniversalTestDetailModal
      key="d"
      test={fromProviderTest(row as never)}
      onClose={() => undefined}
    />,
  ];
  for (const surface of surfaces) {
    render(<TestProviders>{surface}</TestProviders>);
    await Promise.resolve();
    expect(document.body.textContent).not.toMatch(
      /clinical review|clinician reviews|no review/i,
    );
    cleanup();
  }
});

describe("the names on a test page", () => {
  const entry = (name: string) => ({
    slug: "m",
    name,
    description: null,
    category: null,
  });
  it("say the library's name where the provider uses another", () => {
    const row = listedRow({ biomarker_count: 3 });
    const client = seededQueryClient();
    client.setDefaultOptions({ queries: { staleTime: Infinity } });
    client.setQueryData(testBiomarkerChipsQuery(row.id).queryKey, [
      { label: "Free thyroxine", entry: entry("Free T4") },
      { label: "Vitamin-B12 (active)", entry: entry("Vitamin B12") },
      { label: "Zinc", entry: null },
    ]);
    render(
      <QueryClientProvider client={client}>{page(row)}</QueryClientProvider>,
    );
    expect(screen.getByText("In our library: Free T4")).toBeVisible();
    expect(screen.getAllByText(/In our library/)).toHaveLength(1);
  });
});
