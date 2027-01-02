import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";
import { TestProviders } from "@/test/test-providers";

const address = vi.hoisted(() => ({ testId: "first" }));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  useNavigate: () => () => {},
  useParams: () => ({ testId: address.testId }),
  useLocation: () => ({ pathname: "/", search: "" }),
}));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/lib/viewPricing", () => ({
  priceRows: async (rows: object[]) =>
    rows.map((row) => ({ ...row, collection_routes: [] })),
}));
// The first test has an equal at another provider. The second has none.
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: queryStub((table, calls) => {
      const asks = (value: string) =>
        calls.some(([, args]) => args.includes(value));
      if (table === "comparison_test_groups")
        return calls.some(([method]) => method === "maybeSingle")
          ? { data: asks("first") ? { group_key: "g" } : null, error: null }
          : { data: [{ provider_test_id: "other" }], error: null };
      if (table === "provider_tests")
        return {
          data: [
            {
              id: "other",
              provider_id: "medichecks",
              test_name: "Thyroid at Medichecks",
              price: 40,
              url: null,
            },
          ],
          error: null,
        };
      return { data: [], error: null };
    }).from,
  },
}));

import ProviderTestDetailPage from "@/pages/ProviderTestDetailPage";

const listed = (id: string, name: string) => ({
  id,
  test_name: name,
  category: "General health",
  description: "",
  url: `https://provider.example/${id}`,
  price: 50,
  collection_routes: [],
  biomarkers_list: null,
  biomarker_count: null,
});
const page = (id: string, name: string) => (
  <TestProviders>
    <ProviderTestDetailPage
      providerId="clinilabs"
      initialTest={listed(id, name) as never}
      initialTestKey={id}
    />
  </TestProviders>
);

describe("going from one test page to another", () => {
  it("does not leave the last test's price comparison beside the next test", async () => {
    address.testId = "first";
    const view = render(page("first", "Thyroid Check"));
    await waitFor(() =>
      expect(screen.getAllByText("Thyroid at Medichecks").length).toBeTruthy(),
    );

    address.testId = "second";
    view.rerender(page("second", "Vitamin D"));
    await screen.findByRole("heading", { level: 1, name: "Vitamin D" });
    await new Promise((done) => setTimeout(done, 20));
    expect(screen.queryAllByText("Thyroid at Medichecks")).toEqual([]);
  });
});
