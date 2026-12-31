import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

vi.mock("@/lib/router-compat", () => ({
  Link: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: "/", search: "" }),
}));
// The page looks up comparable tests and its biomarkers after it mounts.
// Neither matters here, so both reads answer with nothing.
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

import ProviderTestDetailTemplate, {
  type ProviderTestData,
} from "@/components/templates/ProviderTestDetailTemplate";
import { getProviderConfig } from "@/constants/providerTestPageConfig";
import { providers } from "@/constants/providers";
import {
  toShownAccreditations,
  type AccreditationRow,
} from "@/lib/provider-accreditation";
import { TestProviders } from "@/test/test-providers";

const TEST_URL = "https://provider.example/full-blood-count";
const test: ProviderTestData = {
  id: "t-1",
  test_name: "Full Blood Count",
  category: "General health",
  description: "",
  url: TEST_URL,
  price: 50,
  collection_routes: [],
};

const row = (over: Partial<AccreditationRow>): AccreditationRow => ({
  provider_id: "clinilabs",
  scheme: "ukas",
  status: "verified",
  holder_name: "Clinilabs Limited",
  holder_is_partner: false,
  reference: "27641",
  register_url: "https://www.ukas.com/download-schedule/27641/Medical",
  evidence_url: null,
  scope_note: null,
  covers_testing: null,
  checked_on: "2026-12-30",
  is_shown: true,
  ...over,
});

const page = (
  providerId: string,
  rows: Partial<AccreditationRow>[] = [],
  soldOut: string[] = [],
) => {
  const providerConfig = getProviderConfig(providerId);
  if (!providerConfig) throw new Error(`${providerId} has no page settings`);
  const view = render(
    <TestProviders
      accreditations={toShownAccreditations(rows.map(row))}
      soldOut={soldOut}
    >
      <ProviderTestDetailTemplate
        test={test}
        providerConfig={providerConfig}
        isLoading={false}
      />
    </TestProviders>,
  );
  // The page's own content, between the site header and footer.
  const body = view.container.querySelector(".min-h-screen") as HTMLElement;
  return { ...view, body };
};

describe("accreditation on the test page", () => {
  it.each(providers.map((provider) => provider.id))(
    "says nothing about accreditation or regulation for %s when the record shows nothing",
    (providerId) => {
      const { body, unmount } = page(providerId);
      expect(body.textContent).not.toMatch(
        /UKAS|CQC|ISO[ -]?15189|accredit|regulat|ISO certified/i,
      );
      expect(screen.queryByTestId("accreditation-details")).toBeNull();
      unmount();
    },
  );

  it("shows what the record holds, with the register entry, when it shows the provider", () => {
    const { body } = page("clinilabs", [
      {},
      { scheme: "iso15189" },
      {
        scheme: "cqc",
        covers_testing: true,
        reference: "1-12404544065",
        register_url: "https://www.cqc.org.uk/provider/1-12404544065",
      },
    ]);
    const details = within(screen.getByTestId("accreditation-details"));
    expect(details.getByText("UKAS-accredited laboratory")).toBeInTheDocument();
    // The laboratory and the registered name, one line each.
    expect(details.getAllByText("Clinilabs Limited")).toHaveLength(2);
    expect(details.getByText("27641")).toBeInTheDocument();
    expect(
      details.getByRole("link", { name: /UKAS schedule/ }),
    ).toHaveAttribute(
      "href",
      "https://www.ukas.com/download-schedule/27641/Medical",
    );
    expect(
      details.getByRole("link", { name: /CQC register entry/ }),
    ).toHaveAttribute("href", "https://www.cqc.org.uk/provider/1-12404544065");
    // Said once on the page, in plain words.
    expect(body.textContent?.match(/published schedule/g)).toHaveLength(1);
  });

  it("does not borrow another provider's rows", () => {
    page("lola-health", [{}]);
    expect(screen.queryByTestId("accreditation-details")).toBeNull();
  });
});

describe("a sold-out test on the test page", () => {
  it("says so and offers no booking link", () => {
    const { body } = page("clinilabs", [], ["t-1"]);
    expect(screen.getByTestId("sold-out-badge")).toHaveTextContent(
      "Sold out at the provider",
    );
    expect(
      within(body)
        .queryAllByRole("link")
        .filter((link) => link.getAttribute("href")?.startsWith(TEST_URL)),
    ).toEqual([]);
    expect(within(body).queryByRole("link", { name: /Book/ })).toBeNull();
    expect(body.textContent).toContain("Clinilabs lists this test as sold out");
    expect(body.textContent).not.toMatch(/commission/i);
  });

  it("keeps its booking link when the test is in stock or its stock is not known", async () => {
    const { body } = page("clinilabs", [], ["another-test"]);
    expect(screen.queryByTestId("sold-out-badge")).toBeNull();
    expect(
      (await within(body).findAllByRole("link")).some((link) =>
        link.getAttribute("href")?.startsWith(TEST_URL),
      ),
    ).toBe(true);
  });
});

describe("support details on the test page", () => {
  it("shows the one number both typed copies agreed on", () => {
    const { body } = page("medichecks");
    expect(body.textContent).toContain("Phone: 03450 600 600");
  });

  it("shows no phone or email where the two copies disagreed", () => {
    const { body } = page("goodbody-clinic");
    expect(body.textContent).not.toMatch(/Phone:|Email:|Support/);
  });
});
