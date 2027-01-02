import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const ID = "ef460159-82b6-4407-bca1-467ebad44d1f";
const { lookup, degraded } = vi.hoisted(() => ({
  lookup: vi.fn(),
  degraded: vi.fn(),
}));
let chipsFail = false;

vi.mock("@/utils/testSlugLookup", () => ({ findTestByIdOrSlug: lookup }));
vi.mock("@/lib/render-degraded", () => ({ markRenderDegraded: degraded }));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: ReactNode; to?: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => () => {},
  useParams: () => ({ testId: ID }),
  useLocation: () => ({ pathname: "/", search: "" }),
}));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/layout/Footer", () => ({ default: () => null }));
vi.mock("@/components/tests/SimilarTestsSection", () => ({
  default: () => null,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: queryStub((table) => {
      if (table === "provider_test_biomarkers")
        return chipsFail
          ? { data: null, error: { message: "timeout" } }
          : {
              data: [{ raw_label: "Serum ferritin", biomarker_id: "b1" }],
              error: null,
            };
      if (table === "biomarker_library_public")
        return {
          data: [
            {
              id: "b1",
              slug: "ferritin",
              biomarker_name: "Ferritin",
              description: null,
              category: null,
            },
          ],
          error: null,
        };
      return { data: [], error: null };
    }).from,
  },
}));

import { Route } from "@/routes/provider.$providerId.tests.$testId";
import { Route as TestsIndexRoute } from "@/routes/provider.$providerId.tests.index";
import ProviderTestDetailPage from "@/pages/ProviderTestDetailPage";

const listed = {
  id: ID,
  test_name: "Ferritin Blood Test",
  category: "Vitamins",
  description: "Checks your iron stores.",
  url: "https://provider.example/products/ferritin",
  price: 39,
  biomarkers_list: ["Ferritin"],
  biomarker_count: 1,
  collection_routes: [],
};
type Test = Omit<Partial<typeof listed>, "biomarkers_list"> & {
  biomarkers_list?: string[] | null;
  is_addon?: boolean;
};

// The route's own functions, called as the router calls them.
const options = Route.options as unknown as {
  beforeLoad: (input: object) => unknown;
  loader: (input: object) => Promise<{ test: Test | null; soldOut: boolean }>;
  head: (input: object) => {
    meta: Record<string, string>[];
    links?: { rel: string; hrefLang?: string; href: string }[];
    scripts?: { children: string }[];
  };
};
const params = { providerId: "clinilabs", testId: ID };
const client = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

const load = async (queryClient = client()) => ({
  queryClient,
  data: await options.loader({ context: { queryClient }, params }),
});
const robots = (head: { meta: Record<string, string>[] }) =>
  head.meta.find((tag) => tag["name"] === "robots")?.["content"];

const serverHtml = async () => {
  const { queryClient, data } = await load();
  return renderToString(
    <QueryClientProvider client={queryClient}>
      <ProviderTestDetailPage
        providerId="clinilabs"
        initialTest={data.test as never}
        initialTestKey={ID}
      />
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  chipsFail = false;
  lookup.mockReset().mockResolvedValue(listed);
  degraded.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("the test page as the server sends it", () => {
  it("names its biomarkers with their library links and carries the booking link", async () => {
    const html = await serverHtml();
    expect(html).toContain("Biomarkers tested (1)");
    expect(html).toContain("Serum ferritin");
    expect(html).toMatch(/href="[^"]*ferritin[^"]*"[^>]*>.*Serum ferritin/s);
    expect(html).toContain(
      'href="https://provider.example/products/ferritin?utm_source=',
    );
    expect(html).not.toContain("animate-pulse");
  });

  it("falls back to the row's own list when the biomarker read fails", async () => {
    chipsFail = true;
    const html = await serverHtml();
    expect(html).toContain("Biomarkers tested (1)");
    expect(html).toContain("Ferritin");
  });

  it("states no count for a test with no list", async () => {
    lookup.mockResolvedValue({
      ...listed,
      id: "no-list",
      biomarkers_list: null,
      biomarker_count: null,
    });
    const { data } = await load();
    const html = renderToString(
      <QueryClientProvider client={client()}>
        <ProviderTestDetailPage
          providerId="clinilabs"
          initialTest={data.test as never}
          initialTestKey={ID}
        />
      </QueryClientProvider>,
    );
    expect(html).not.toContain("Biomarkers tested");
    expect(html).toContain("Not stated by provider");
  });
});

describe("a lookup that fails", () => {
  it("marks the render, so the page cache does not keep it, and describes no test", async () => {
    lookup.mockRejectedValue(new Error("timeout"));
    const { data } = await load();
    expect(degraded).toHaveBeenCalledTimes(1);
    expect(data.test).toBeNull();
    const head = options.head({ params, loaderData: data });
    expect(JSON.stringify(head)).not.toMatch(/MedicalTest|Test details/);
  });

  it("is not marked when the test is found", async () => {
    await load();
    expect(degraded).not.toHaveBeenCalled();
  });

  it("offers another try, and never says the test was removed", async () => {
    lookup.mockRejectedValueOnce(new Error("timeout"));
    render(
      <QueryClientProvider client={client()}>
        <ProviderTestDetailPage providerId="clinilabs" />
      </QueryClientProvider>,
    );
    await screen.findByText("We could not load this test");
    expect(document.body.textContent).not.toMatch(/not found|removed/i);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    await screen.findByRole("heading", { name: "Ferritin Blood Test" });
  });

  it("says the test is not listed when the lookup ran and found none", async () => {
    lookup.mockResolvedValue(null);
    render(
      <QueryClientProvider client={client()}>
        <ProviderTestDetailPage providerId="clinilabs" />
      </QueryClientProvider>,
    );
    await screen.findByText("Test not found");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

describe("the head of a test page", () => {
  const headOf = (test: Test) =>
    options.head({
      params,
      loaderData: { test: { ...listed, ...test }, soldOut: false },
    });

  it("comes from the loaded test, with the number the page states", async () => {
    const text = JSON.stringify(
      headOf({ biomarkers_list: ["HPV 16", "HPV 18"], biomarker_count: 24 }),
    );
    expect(text).toContain("24 biomarkers measured");
    expect(text).toContain("Ferritin Blood Test | Clinilabs");
  });

  it("states no number when the row holds none", () => {
    expect(
      JSON.stringify(
        headOf({ biomarkers_list: null, biomarker_count: undefined }),
      ),
    ).not.toContain("measured");
  });

  it("keeps an add-on out of search results, in the server's own HTML", () => {
    const addon = headOf({ is_addon: true });
    expect(robots(addon)).toBe("noindex, follow");
    expect(addon.links?.some((link) => link.rel === "alternate")).toBe(false);
    expect(robots(headOf({}))).toBeUndefined();
    // Nor is it a product with an offer of its own in the page's data.
    const data = (head: typeof addon) =>
      (head.scripts ?? []).map((script) => script.children).join();
    expect(data(headOf({ price: 50 }))).toContain('"Offer"');
    expect(data(headOf({ price: 50, is_addon: true }))).not.toMatch(
      /"Product"|"Offer"/,
    );
  });
});

describe("old addresses", () => {
  const thrownBy = (run: () => unknown) => {
    try {
      run();
    } catch (thrown) {
      return thrown as { options: Record<string, unknown> };
    }
    throw new Error("nothing was thrown");
  };

  it("keeps the query string when a provider's old name redirects", () => {
    const { options: to } = thrownBy(() =>
      options.beforeLoad({
        params: { ...params, providerId: "randox-health" },
      }),
    );
    expect(to).toMatchObject({
      statusCode: 301,
      search: true,
      params: { providerId: "randox", testId: ID },
    });
  });

  it("goes to the provider's page in one hop from the old tests address", () => {
    const index = TestsIndexRoute.options as unknown as {
      beforeLoad: (input: object) => unknown;
    };
    const { options: to } = thrownBy(() =>
      index.beforeLoad({ params: { providerId: "randox-health" } }),
    );
    expect(to).toMatchObject({
      statusCode: 301,
      params: { providerId: "randox" },
    });
  });
});
