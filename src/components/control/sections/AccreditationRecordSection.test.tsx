import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccreditationRecordRow } from "@/api/supabase/accreditationRecord.api";
import { renderControl } from "@/test/render-control";

const api = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: api.rpc },
}));

import AccreditationRecordSection from "./AccreditationRecordSection";

const row = (
  provider_id: string,
  scheme: string,
  rest: Partial<AccreditationRecordRow> = {},
): AccreditationRecordRow => ({
  provider_id,
  provider_name: provider_id,
  scheme,
  status: null,
  holder_name: null,
  holder_is_partner: null,
  reference: null,
  register_url: null,
  evidence_url: null,
  scope_note: null,
  covers_testing: null,
  checked_on: null,
  note: null,
  research_source: null,
  is_shown: false,
  listed_tests: 0,
  ...rest,
});

const LAB_NOTE = "UKAS ISO 15189:2022 (Lab No. 27641, in-house lab)";
const PARTNERS = "Eurofins Clinical Diagnostics UK Ltd, Inuvi Diagnostics Ltd";

/** Shaped like the function's answer: every provider, three rows each. */
const RECORD: AccreditationRecordRow[] = [
  row("clinilabs", "ukas", {
    status: "verified",
    holder_is_partner: false,
    reference: "Lab No. 27641",
    register_url: "https://www.ukas.com/example-entry",
    checked_on: "2026-08-13",
    note: LAB_NOTE,
    research_source: "claude/clinilabs-accreditation-research-2026-08-13.md",
    is_shown: true,
    listed_tests: 139,
  }),
  row("clinilabs", "iso15189", {
    status: "verified",
    holder_is_partner: false,
    reference: "Lab No. 27641",
    checked_on: "2026-08-13",
    note: LAB_NOTE,
    research_source: "claude/clinilabs-accreditation-research-2026-08-13.md",
    is_shown: true,
    listed_tests: 139,
  }),
  row("clinilabs", "cqc", {
    status: "verified",
    reference: "Location ID 1-12815843796",
    covers_testing: true,
    scope_note: "Diagnostic and screening procedures",
    evidence_url: "javascript:alert(1)",
    checked_on: "2026-08-13",
    is_shown: true,
    listed_tests: 139,
  }),
  row("lola-health", "ukas", { status: "claimed", checked_on: "2026-08-13" }),
  row("lola-health", "iso15189", { status: "owner_confirmed" }),
  row("lola-health", "cqc", {
    status: "verified",
    reference: "Location ID 1-1",
    covers_testing: false,
    checked_on: "2026-08-13",
  }),
  row("london-health-company", "ukas", { status: "none", listed_tests: 1 }),
  row("london-health-company", "iso15189", { listed_tests: 1 }),
  row("london-health-company", "cqc", {
    status: "retired",
    listed_tests: 1,
  }),
  row("medichecks", "ukas", {
    status: "verified",
    holder_name: PARTNERS,
    holder_is_partner: true,
    reference: "#9256, #10641",
    checked_on: "2026-08-14",
    is_shown: true,
    listed_tests: 192,
  }),
  row("medichecks", "iso15189", {
    status: "verified",
    holder_name: PARTNERS,
    holder_is_partner: true,
    reference: "#9256, #10641",
    checked_on: "2026-08-14",
    is_shown: true,
    listed_tests: 192,
  }),
  row("medichecks", "cqc", {
    status: "claimed",
    holder_name: PARTNERS,
    holder_is_partner: true,
    covers_testing: true,
    checked_on: "2026-08-14",
    listed_tests: 192,
  }),
];

const answers = (answer: unknown) => api.rpc.mockResolvedValue(answer);
const provider = (name: string) => screen.findByRole("region", { name });
/** The table row of one scheme inside a provider's block. */
const schemeRow = (block: HTMLElement, scheme: string) =>
  within(block).getByText(scheme).closest("tr") as HTMLElement;

beforeEach(() => {
  api.rpc.mockReset();
});

describe("Accreditation record tab", () => {
  it("reads the record through the admin function", async () => {
    answers({ data: RECORD, error: null });
    renderControl(<AccreditationRecordSection />);
    await provider("Clinilabs");
    expect(api.rpc).toHaveBeenCalledWith("admin_provider_accreditations");
  });

  it("shows what backs a badge: status, reference, holder, date checked and where to read it", async () => {
    answers({ data: RECORD, error: null });
    renderControl(<AccreditationRecordSection />);
    const block = await provider("Clinilabs");
    expect(within(block).getByText("139 listed tests")).toBeInTheDocument();

    const ukas = schemeRow(block, "UKAS accreditation");
    expect(ukas).toHaveTextContent("Matched to the register");
    expect(ukas).toHaveTextContent("Shown");
    expect(ukas).not.toHaveTextContent("Not shown");
    expect(ukas).toHaveTextContent("Lab No. 27641");
    expect(ukas).toHaveTextContent("The provider's own");
    // A date, in UK form.
    expect(ukas).toHaveTextContent("13 Aug 2026");
    const link = within(ukas).getByRole("link", { name: "Register entry" });
    expect(link).toHaveAttribute("href", "https://www.ukas.com/example-entry");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");

    const cqc = schemeRow(block, "CQC registration");
    expect(cqc).toHaveTextContent("Location ID 1-12815843796");
    expect(cqc).toHaveTextContent("Testing");
    expect(cqc).toHaveTextContent("Diagnostic and screening procedures");
  });

  it("says in the site's own words what a visitor sees for each provider", async () => {
    answers({ data: RECORD, error: null });
    renderControl(<AccreditationRecordSection />);
    expect(await provider("Clinilabs")).toHaveTextContent(
      "Visitors see: UKAS-accredited laboratory. Registered with the Care Quality Commission (CQC)",
    );
    // A partner laboratory is named as one, and a claimed CQC entry adds nothing.
    const medichecks = await provider("Medichecks");
    expect(medichecks).toHaveTextContent(
      "Visitors see: Analysed by a UKAS-accredited partner laboratory",
    );
    expect(medichecks).not.toHaveTextContent("Care Quality Commission");
    expect(schemeRow(medichecks, "UKAS accreditation")).toHaveTextContent(
      `${PARTNERS}A partner`,
    );
    expect(await provider("Lola Health")).toHaveTextContent(
      "Visitors see: no badge",
    );
    expect(await provider("London Health Company")).toHaveTextContent(
      "Visitors see: no badge",
    );
  });

  it.each([
    [
      "a claim",
      "Lola Health",
      "UKAS accreditation",
      "Claimed by the provider",
      "A claim needs a register match.",
    ],
    [
      "a sign-off with no reference",
      "Lola Health",
      "ISO 15189",
      "Signed off by the owner",
      "A sign-off needs a reference.",
    ],
    [
      "a CQC registration that does not cover testing",
      "Lola Health",
      "CQC registration",
      "Matched to the register",
      "The registration is not recorded as covering testing.",
    ],
    [
      "nothing held",
      "London Health Company",
      "UKAS accreditation",
      "Nothing held",
      "Nothing is held.",
    ],
    [
      "a provider and scheme with no row",
      "London Health Company",
      "ISO 15189",
      "No entry",
      "The record holds no entry.",
    ],
  ])("says why %s shows no badge", async (_, name, scheme, status, reason) => {
    answers({ data: RECORD, error: null });
    renderControl(<AccreditationRecordSection />);
    const line = schemeRow(await provider(name), scheme);
    expect(line).toHaveTextContent(status);
    expect(line).toHaveTextContent("Not shown");
    expect(line).toHaveTextContent(reason);
  });

  it("takes shown or not shown from the database, never from the status", async () => {
    // A verified row the database does not show stays not shown.
    answers({
      data: [
        row("randox", "ukas", {
          status: "verified",
          reference: "Lab ID 9329",
          checked_on: "2026-08-13",
          is_shown: false,
        }),
      ],
      error: null,
    });
    renderControl(<AccreditationRecordSection />);
    const block = await provider("Randox Health");
    expect(schemeRow(block, "UKAS accreditation")).toHaveTextContent(
      "Not shown",
    );
    expect(block).toHaveTextContent("Visitors see: no badge");
  });

  it("prints no database word for a status or a scheme", async () => {
    answers({ data: RECORD, error: null });
    renderControl(<AccreditationRecordSection />);
    const block = await provider("London Health Company");
    // "retired" is a status this page has no words for.
    expect(schemeRow(block, "CQC registration")).toHaveTextContent(
      "A status this page does not know",
    );
    expect(document.body.textContent).not.toMatch(
      /owner_confirmed|iso15189|retired|\bverified\b|\bclaimed\b|\bnone\b|\bcqc\b|\bukas\b|\btrue\b|\bfalse\b|\bnull\b/,
    );
  });

  it("turns only an https address into a link", async () => {
    answers({ data: RECORD, error: null });
    renderControl(<AccreditationRecordSection />);
    const block = await provider("Clinilabs");
    expect(within(block).getAllByRole("link")).toHaveLength(1);
    expect(document.body.innerHTML).not.toContain("javascript:");
  });

  it("keeps the research note once for the schemes that share it, with the file it came from", async () => {
    answers({ data: RECORD, error: null });
    renderControl(<AccreditationRecordSection />);
    const block = await provider("Clinilabs");
    expect(
      within(block).getByText(
        "Research note, UKAS accreditation and ISO 15189",
      ),
    ).toBeInTheDocument();
    expect(within(block).getAllByText(LAB_NOTE)).toHaveLength(1);
    expect(
      within(block).getByText(
        "claude/clinilabs-accreditation-research-2026-08-13.md",
      ),
    ).toBeInTheDocument();
  });

  it("is read only: no button, no field, no form", async () => {
    answers({ data: RECORD, error: null });
    const { container } = renderControl(<AccreditationRecordSection />);
    await provider("Clinilabs");
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(container.querySelector("form, input, select, textarea")).toBeNull();
  });

  it.each([
    [
      "an admin without the two-step sign-in",
      { message: "Two-step sign-in required", code: "42501" },
      "The database refused this request. Sign in again with your two-step code.",
    ],
    [
      "a database that does not have the record yet",
      { message: "Could not find the function", code: "PGRST202" },
      "Not available yet.",
    ],
  ])("shows a failed read as failed for %s", async (_, error, words) => {
    answers({ data: null, error });
    renderControl(<AccreditationRecordSection />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "The accreditation record could not be loaded.",
    );
    expect(alert).toHaveTextContent(words);
    // Never an empty record: no provider and no "no badge".
    expect(screen.queryByText(/Visitors see/)).toBeNull();
    expect(screen.queryByText(/No provider is on this copy/)).toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });

  it("says so when the database lists no provider", async () => {
    answers({ data: [], error: null });
    renderControl(<AccreditationRecordSection />);
    expect(
      await screen.findByText("No provider is on this copy of the database."),
    ).toBeInTheDocument();
  });
});
