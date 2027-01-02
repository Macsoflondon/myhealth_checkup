import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const db = vi.hoisted(() => ({
  from: undefined as unknown as (table: string) => unknown,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.from(table) },
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));

import { EnhancedComparisonTable } from "@/components/compare/EnhancedComparisonTable";
import { GroupedTestsTable } from "@/components/compare/GroupedTestsTable";
import { ProviderComparisonTable } from "@/components/compare/ProviderComparisonTable";
import { transformRawTestToEnhanced } from "@/hooks/useEnhancedComparison";
import { TestProviders } from "@/test/test-providers";
import type { CompareTestData } from "@/types";

const uuid = (i: number) => `ef460159-82b6-4407-bca1-00000000000${i}`;
/** One test whose page states a review, one that refuses it, one silent. */
const facts = [true, false, null].map((stated, i) => ({
  id: uuid(i),
  gp_review_included: stated,
  clinical_review_type: null,
  clinical_review_fee: null,
}));
const providers = ["medichecks", "randox", "clinilabs"];

const tables = {
  "the side-by-side table": () => (
    <EnhancedComparisonTable
      result={{
        tests: providers.map((provider_id, i) =>
          transformRawTestToEnhanced({
            id: uuid(i),
            test_name: `T${i}`,
            provider_id,
            price: 40,
            collection_routes: [],
          }),
        ),
        bestValue: null,
        fastestResults: null,
        mostComprehensive: null,
        biomarkerOverlap: [],
        uniqueBiomarkers: {},
      }}
      onRemoveTest={() => undefined}
      onBookTest={() => undefined}
    />
  ),
  "the comparison results": () => (
    <ProviderComparisonTable
      tests={providers.map((provider, i): CompareTestData => ({
        id: uuid(i),
        name: `T${i}`,
        provider,
        providerLogo: "",
        collection_routes: [],
        price: 40,
        category: "",
        description: "",
        available: true,
        features: { turnaround: "", collection: "" },
      }))}
    />
  ),
  "a category's table": () => (
    <GroupedTestsTable
      tests={providers.map((provider, i) => ({
        id: uuid(i),
        testName: "Thyroid",
        provider,
        price: 40,
        collection_routes: [],
        homeKitAvailable: true,
        clinicVisitAvailable: false,
      }))}
    />
  ),
};

describe.each(Object.entries(tables))("reviews in %s", (name, table) => {
  let stub: ReturnType<typeof queryStub>;
  let down: boolean;
  beforeEach(() => {
    down = false;
    stub = queryStub(() =>
      down
        ? { data: null, error: { message: "down" } }
        : { data: facts, error: null },
    );
    db.from = stub.from;
  });
  const show = () => {
    const view = render(<TestProviders>{table()}</TestProviders>);
    if (name === "a category's table")
      fireEvent.click(screen.getByRole("button", { name: "Expand all" }));
    return view.container;
  };

  it("say what the test page says, from one read for all rows", async () => {
    const page = show();
    await waitFor(() => expect(page.textContent).toMatch(/Not included/));
    expect(page.textContent!.match(/Included/g)).toHaveLength(1);
    expect(page.textContent!.match(/Not included/g)).toHaveLength(1);
    expect(
      stub.queries.filter(({ table: from }) => from === "provider_tests"),
    ).toHaveLength(1);
  });

  it("say nothing when the read failed", async () => {
    down = true;
    const page = show();
    await waitFor(() => expect(stub.queries.length).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(page.textContent).not.toMatch(/Included|Not included/);
  });
});
