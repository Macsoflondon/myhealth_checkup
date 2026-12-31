import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/router-compat", () => ({ useNavigate: () => vi.fn() }));

import ProviderTestDetailModal from "@/components/providers/ProviderTestDetailModal";
import type { ProviderTestCardData } from "@/components/providers/ProviderTestCard";
import {
  toShownAccreditations,
  type AccreditationRow,
} from "@/lib/provider-accreditation";
import { TestProviders } from "@/test/test-providers";

/**
 * The details dialog says nothing about accreditation that the record does
 * not show.
 *
 * It first guessed from who the provider was ("UKAS accredited lab" for every
 * Medichecks test). From 20/10/2026 it read three flags stored on each test,
 * which every sync copied from test to test, so they were true on all nine
 * providers. Since 31/12/2026 it reads the accreditation record through
 * useProviderAccreditations(), as every other surface does.
 */
const test: ProviderTestCardData = {
  id: "t-1",
  provider_id: "medichecks",
  test_name: "Thyroid Function Blood Test",
  collection_routes: null,
  price: 39,
  url: "https://provider.example/thyroid",
};

const row = (over: Partial<AccreditationRow>): AccreditationRow => ({
  provider_id: "medichecks",
  scheme: "ukas",
  status: "verified",
  holder_name: "Inuvi Diagnostics Limited",
  holder_is_partner: true,
  reference: "10641",
  register_url: "https://www.ukas.com/download-schedule/10641/Medical/",
  evidence_url: null,
  scope_note: null,
  covers_testing: null,
  checked_on: "2026-12-30",
  is_shown: true,
  ...over,
});

const open = (
  over: Partial<ProviderTestCardData>,
  rows: Partial<AccreditationRow>[],
  soldOut: string[] = [],
) =>
  render(
    <TestProviders
      accreditations={toShownAccreditations(rows.map(row))}
      soldOut={soldOut}
    >
      <ProviderTestDetailModal
        test={{ ...test, ...over }}
        providerName="Medichecks"
        open
        onOpenChange={() => undefined}
      />
    </TestProviders>,
  );

describe("accreditation in the test details dialog", () => {
  it("shows no section when the record shows nothing for the provider", () => {
    open({}, []);
    expect(screen.queryByTestId("accreditation-details")).toBeNull();
    expect(document.body.textContent).not.toMatch(/UKAS|CQC|ISO 15189/);
  });

  it("takes nothing from flags stored on the test", () => {
    const flagged = {
      lab_ukas_accredited: true,
      lab_cqc_regulated: true,
      lab_iso15189: true,
    } as Partial<ProviderTestCardData>;
    open(flagged, [{ status: "claimed" }]);
    expect(screen.queryByTestId("accreditation-details")).toBeNull();
    expect(document.body.textContent).not.toMatch(/UKAS|CQC|ISO 15189/);
  });

  it("shows no section for another provider's row", () => {
    open({ provider_id: "lola-health" }, [{}]);
    expect(screen.queryByTestId("accreditation-details")).toBeNull();
  });

  it("names the partner laboratory, its reference and the date checked", () => {
    open({}, [{}]);
    const details = within(screen.getByTestId("accreditation-details"));
    expect(
      details.getByText("Analysed by a UKAS-accredited partner laboratory"),
    ).toBeInTheDocument();
    expect(details.getByText("Inuvi Diagnostics Limited")).toBeInTheDocument();
    expect(details.getByText("10641")).toBeInTheDocument();
    expect(details.getByText("30/12/2026")).toBeInTheDocument();
    // A card's dialog links to our own pages and to booking, nowhere else.
    expect(details.queryAllByRole("link")).toEqual([]);
  });
});

describe("a sold-out test in the details dialog", () => {
  it("says so and offers no booking link", () => {
    open({}, [], ["t-1"]);
    expect(screen.getByTestId("sold-out-notice")).toHaveTextContent(
      "Sold out at the provider",
    );
    expect(screen.queryByRole("link", { name: /Book/ })).toBeNull();
    expect(document.body.textContent).not.toMatch(/commission|taken to/i);
  });

  it("keeps the booking link for a test that is not sold out", () => {
    open({}, [], ["another-test"]);
    expect(screen.queryByTestId("sold-out-notice")).toBeNull();
    expect(screen.getByRole("link", { name: /Book/ })).toHaveAttribute(
      "href",
      "https://provider.example/thyroid",
    );
  });
});
