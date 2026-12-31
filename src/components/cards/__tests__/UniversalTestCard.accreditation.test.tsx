import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/services/provider-accreditation-service", () => ({
  fetchProviderAccreditations: service.fetch,
}));

import { TestProviders } from "@/test/test-providers";
import {
  toShownAccreditations,
  type AccreditationRow,
} from "@/lib/provider-accreditation";
import { soldOutTestsQuery } from "@/hooks/queries/useSoldOutTests";
import {
  UniversalTestCard,
  UniversalTestDetailModal,
  type UniversalTestData,
} from "../UniversalTestCard";

const test = (over: Partial<UniversalTestData> = {}): UniversalTestData => ({
  id: "t-1",
  provider_id: "medichecks",
  collection_routes: null,
  test_name: "Thyroid Function Blood Test",
  price: 39,
  url: "https://provider.example/thyroid",
  biomarker_count: 3,
  ...over,
});

const row = (over: Partial<AccreditationRow>): AccreditationRow => ({
  provider_id: "medichecks",
  scheme: "ukas",
  status: "verified",
  holder_name: null,
  holder_is_partner: null,
  reference: "10641",
  register_url: null,
  evidence_url: null,
  scope_note: null,
  covers_testing: null,
  checked_on: "2026-12-30",
  is_shown: true,
  ...over,
});
const record = (...rows: Partial<AccreditationRow>[]) =>
  toShownAccreditations(rows.map(row));

const chips = () =>
  screen.queryAllByTestId("accreditation-chip").map((chip) => chip.textContent);

describe("accreditation on a test card", () => {
  // A braced body: Vitest calls whatever a hook returns as its clean-up.
  beforeEach(() => {
    service.fetch.mockReset();
  });

  it("shows no badge when the record shows nothing", () => {
    render(<UniversalTestCard test={test()} />, { wrapper: TestProviders });
    expect(chips()).toEqual([]);
    expect(document.body.textContent).not.toMatch(/UKAS|CQC|ISO 15189/);
  });

  it("shows no badge when the record's rows are claimed or none", () => {
    render(
      <TestProviders
        accreditations={record(
          { status: "claimed" },
          { scheme: "iso15189", status: "none" },
          { scheme: "cqc", status: "claimed", covers_testing: true },
        )}
      >
        <UniversalTestCard test={test()} />
      </TestProviders>,
    );
    expect(chips()).toEqual([]);
    expect(document.body.textContent).not.toMatch(/UKAS|CQC|ISO 15189/);
  });

  it("takes nothing from flags on the listing row or from who the provider is", () => {
    // The old card read a typed table: every EDGE and Medichecks card showed
    // UKAS and CQC. A row that carries flags of its own must not show them
    // either: the record alone decides.
    const flagged = {
      ...test({ provider_id: "sports-blood-tests" }),
      lab_ukas_accredited: true,
      lab_cqc_regulated: true,
      lab_iso15189: true,
    } as UniversalTestData;
    render(
      <TestProviders accreditations={record({ provider_id: "clinilabs" })}>
        <UniversalTestCard test={flagged} />
      </TestProviders>,
    );
    expect(chips()).toEqual([]);
    expect(document.body.textContent).not.toMatch(/UKAS|CQC|ISO 15189/);
  });

  it("shows the record's badges, worded about the laboratory and the provider", () => {
    render(
      <TestProviders
        accreditations={record(
          { provider_id: "clinilabs" },
          { provider_id: "clinilabs", scheme: "iso15189" },
          { provider_id: "clinilabs", scheme: "cqc", covers_testing: true },
        )}
      >
        <UniversalTestCard test={test({ provider_id: "clinilabs" })} />
      </TestProviders>,
    );
    expect(chips()).toEqual([
      "UKAS labUKAS-accredited laboratory",
      "CQC registeredRegistered with the Care Quality Commission (CQC)",
    ]);
  });

  it("says partner laboratory when the holder is a partner", () => {
    render(
      <TestProviders accreditations={record({ holder_is_partner: true })}>
        <UniversalTestCard test={test()} />
      </TestProviders>,
    );
    expect(chips()).toEqual([
      "UKAS partner labAnalysed by a UKAS-accredited partner laboratory",
    ]);
  });

  it("shows no CQC badge for a registration that does not cover testing", () => {
    render(
      <TestProviders
        accreditations={record({
          provider_id: "lola-health",
          scheme: "cqc",
          covers_testing: false,
        })}
      >
        <UniversalTestCard test={test({ provider_id: "lola-health" })} />
      </TestProviders>,
    );
    expect(chips()).toEqual([]);
  });

  it("shows no badge while the record is unread, and none when the read fails", async () => {
    service.fetch.mockRejectedValue(new Error("no such table"));
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    queryClient.setQueryData(soldOutTestsQuery.queryKey, []);
    render(
      <QueryClientProvider client={queryClient}>
        <UniversalTestCard test={test()} />
      </QueryClientProvider>,
    );
    expect(chips()).toEqual([]);
    await waitFor(() => expect(service.fetch).toHaveBeenCalled());
    expect(chips()).toEqual([]);
  });

  it("lists what the record holds in the card's details, without a link off the site", () => {
    render(
      <TestProviders
        accreditations={record({
          holder_name: "Inuvi Diagnostics Limited",
          holder_is_partner: true,
          register_url: "https://www.ukas.com/download-schedule/10641/Medical/",
          evidence_url: "https://www.medichecks.com/pages/our-laboratories",
        })}
      >
        <UniversalTestDetailModal test={test()} onClose={() => undefined} />
      </TestProviders>,
    );
    const details = within(screen.getByTestId("accreditation-details"));
    expect(
      details.getByText("Analysed by a UKAS-accredited partner laboratory"),
    ).toBeInTheDocument();
    expect(details.getByText("Inuvi Diagnostics Limited")).toBeInTheDocument();
    expect(details.getByText("10641")).toBeInTheDocument();
    expect(details.getByText("30/12/2026")).toBeInTheDocument();
    expect(details.queryAllByRole("link")).toEqual([]);
  });

  it("leaves the section out of the details when the record shows nothing", () => {
    render(
      <UniversalTestDetailModal test={test()} onClose={() => undefined} />,
      { wrapper: TestProviders },
    );
    expect(screen.queryByTestId("accreditation-details")).toBeNull();
    expect(screen.queryByText("Accreditation and registration")).toBeNull();
  });
});

describe("a sold-out test on a card", () => {
  it("says so and offers no booking button", () => {
    render(
      <TestProviders soldOut={["t-1"]}>
        <UniversalTestCard test={test()} />
      </TestProviders>,
    );
    expect(screen.getByTestId("sold-out-notice")).toHaveTextContent(
      "Sold out at the provider",
    );
    expect(screen.queryByRole("button", { name: /^Book / })).toBeNull();
  });

  it("is found by the row id when the card is one route of the test", () => {
    render(
      <TestProviders soldOut={["t-1"]}>
        <UniversalTestCard test={test({ id: "t-1::home_kit" })} />
      </TestProviders>,
    );
    expect(screen.getByTestId("sold-out-notice")).toBeInTheDocument();
  });

  it("keeps the booking button for a test in stock or of unknown stock", () => {
    render(
      <TestProviders soldOut={["another-test"]}>
        <UniversalTestCard test={test()} />
      </TestProviders>,
    );
    expect(screen.queryByTestId("sold-out-notice")).toBeNull();
    expect(screen.getByRole("button", { name: /^Book / })).toBeInTheDocument();
  });

  it("offers no booking link, enquiry link or commission note in the details", () => {
    render(
      <TestProviders soldOut={["t-1"]}>
        <UniversalTestDetailModal test={test()} onClose={() => undefined} />
      </TestProviders>,
    );
    expect(screen.getByTestId("sold-out-notice")).toBeInTheDocument();
    expect(
      screen
        .queryAllByRole("link")
        .map((link) => link.getAttribute("href"))
        .filter((href) => !href?.startsWith("/provider/")),
    ).toEqual([]);
    expect(document.body.textContent).not.toMatch(/commission/i);
  });
});
