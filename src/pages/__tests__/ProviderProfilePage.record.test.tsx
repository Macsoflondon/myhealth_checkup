import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider } from "react-helmet-async";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { queryStub } from "@/test/query-stub";

const route = vi.hoisted(() => ({ providerId: "clinilabs" }));
vi.mock("@/lib/router-compat", () => ({
  useParams: () => ({ providerId: route.providerId }),
  Link: ({ to, children }: { to: string; children?: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: queryStub(() => ({ data: [], error: null })).from },
}));
// The page's frame and its grid of tests are not what this file is about.
vi.mock("@/layouts/MainLayout", () => ({
  default: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/providers/ProviderTestsGrid", () => ({
  ProviderTestsGrid: () => null,
}));
vi.mock("@/components/sections/QuizCTABanner", () => ({ default: () => null }));

import ProviderProfilePage from "@/pages/ProviderProfilePage";
import { providers } from "@/constants/providers";
import {
  toShownAccreditations,
  type AccreditationRow,
} from "@/lib/provider-accreditation";
import {
  providerListingFactsQuery,
  type ProviderListingFacts,
} from "@/services/provider-listing-facts";
import { seededQueryClient } from "@/test/test-providers";

const row = (over: Partial<AccreditationRow>): AccreditationRow => ({
  provider_id: "clinilabs",
  scheme: "ukas",
  status: "verified",
  holder_name: "Clinilabs Limited",
  holder_is_partner: false,
  reference: "27641",
  register_url: "https://www.ukas.com/download-schedule/27641/Medical",
  evidence_url: "https://www.clinilabs.co.uk/",
  scope_note: null,
  covers_testing: null,
  checked_on: "2026-12-30",
  is_shown: true,
  ...over,
});

const page = (
  providerId: string,
  rows: Partial<AccreditationRow>[] = [],
  facts?: ProviderListingFacts,
) => {
  route.providerId = providerId;
  const queryClient = seededQueryClient({
    accreditations: toShownAccreditations(rows.map(row)),
  });
  if (facts)
    queryClient.setQueryData(providerListingFactsQuery(providerId).queryKey, {
      ...facts,
      names: [],
    });
  return render(
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <ProviderProfilePage />
      </QueryClientProvider>
    </HelmetProvider>,
  );
};

describe("a provider's page", () => {
  it.each(providers.map((provider) => provider.id))(
    "says nothing about accreditation, and prints no tagline or description, for %s when the record shows nothing",
    (providerId) => {
      const { container, unmount } = page(providerId);
      const words = container.textContent ?? "";
      expect(words).not.toMatch(
        /UKAS|CQC|ISO[ -]?15189|accredit|regulated|Registered clinics/i,
      );
      // The typed table printed these for every provider, whatever it held.
      expect(words).not.toMatch(/Lab Accredited|Trust & Accreditation/);
      expect(container.querySelector("p.italic")).toBeNull();
      expect(screen.queryByTestId("accreditation-details")).toBeNull();
      unmount();
    },
  );

  it("shows what the record holds, with the register entry and its source", () => {
    page("clinilabs", [
      {},
      { scheme: "iso15189" },
      { scheme: "cqc", covers_testing: true, reference: "1-12404544065" },
    ]);
    expect(
      screen
        .getAllByTestId("accreditation-chip")
        .map((chip) => chip.textContent),
    ).toEqual([
      "UKAS-accredited laboratory",
      "Registered with the Care Quality Commission (CQC)",
    ]);
    const details = within(screen.getByTestId("accreditation-details"));
    expect(details.getByText("27641")).toBeInTheDocument();
    expect(details.getByText("1-12404544065")).toBeInTheDocument();
    expect(
      details.getAllByRole("link", { name: /UKAS schedule/ })[0],
    ).toHaveAttribute(
      "href",
      "https://www.ukas.com/download-schedule/27641/Medical",
    );
    expect(details.getAllByRole("link", { name: /Source/ })[0]).toHaveAttribute(
      "rel",
      "noopener noreferrer nofollow",
    );
  });

  it("names a partner laboratory as a partner", () => {
    page("medichecks", [
      {
        provider_id: "medichecks",
        holder_name: "Inuvi Diagnostics Limited",
        holder_is_partner: true,
        reference: "10641",
      },
    ]);
    const details = within(screen.getByTestId("accreditation-details"));
    expect(
      details.getByText("Uses a UKAS-accredited partner laboratory"),
    ).toBeInTheDocument();
    expect(details.getByText("Partner laboratory:")).toBeInTheDocument();
    expect(details.getByText("Inuvi Diagnostics Limited")).toBeInTheDocument();
  });

  it("counts its range and sample options from the listing", () => {
    page("london-health-company", [], {
      tests: 28,
      addOns: 0,
      homeKit: 28,
      clinicVisit: 0,
      nurseVisit: 0,
    });
    const facts = screen.getByTestId("provider-listing-facts");
    expect(facts).toHaveTextContent("28 tests");
    expect(facts).toHaveTextContent("Home kit: 28 of 28 tests");
    // The typed line said "Clinics across London". No listed test has one.
    expect(facts.textContent).not.toMatch(/clinic/i);
  });

  it("links to every listed test in the server's HTML, where no script has run", () => {
    route.providerId = "clinilabs";
    const queryClient = seededQueryClient();
    queryClient.setQueryData(providerListingFactsQuery("clinilabs").queryKey, {
      tests: 1,
      addOns: 1,
      homeKit: 0,
      clinicVisit: 0,
      nurseVisit: 0,
      names: [
        { id: "t1", name: "Iron" },
        { id: "t2", name: "Extra ferritin" },
      ],
    });
    const html = renderToString(
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <ProviderProfilePage />
        </QueryClientProvider>
      </HelmetProvider>,
    );
    const list = /<noscript>(.*?)<\/noscript>/s.exec(html)?.[1] ?? "";
    expect(list).toContain('href="/provider/clinilabs/tests/t1">Iron<');
    expect(list).toContain('href="/provider/clinilabs/tests/t2"');
  });

  it("prints no range or sample line when the listing could not be read", () => {
    page("medichecks");
    const facts = screen.getByTestId("provider-listing-facts");
    expect(facts.textContent).not.toMatch(/\d/);
    expect(facts).toHaveTextContent("Each test shows its own result time.");
  });

  it("shows the phone number both typed copies agreed on, and none where they disagreed", () => {
    const first = page("medichecks");
    expect(first.container).toHaveTextContent("03450 600 600");
    expect(screen.getByRole("link", { name: "03450 600 600" })).toHaveAttribute(
      "href",
      "tel:03450600600",
    );
    first.unmount();
    const second = page("goodbody-clinic");
    expect(second.container.textContent).not.toMatch(
      /01225|020 7099|goodbodywellness|info@goodbodyclinic/,
    );
    expect(second.container.querySelector('a[href^="tel:"]')).toBeNull();
    expect(second.container.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it("answers an unknown provider with the not-found state", () => {
    const { container } = page("blue-horizon");
    expect(container).toHaveTextContent("doesn't exist");
  });
});
