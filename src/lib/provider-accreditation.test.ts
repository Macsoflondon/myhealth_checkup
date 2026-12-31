import { describe, expect, it } from "vitest";
import {
  accreditationBadges,
  accreditationCountLines,
  accreditationCounts,
  accreditationDetails,
  accreditationsFor,
  formatRecordDate,
  toShownAccreditations,
  type AccreditationRow,
} from "./provider-accreditation";

const row = (over: Partial<AccreditationRow>): AccreditationRow => ({
  provider_id: "clinilabs",
  scheme: "ukas",
  status: "verified",
  holder_name: null,
  holder_is_partner: null,
  reference: "27641",
  register_url: null,
  evidence_url: null,
  scope_note: null,
  covers_testing: null,
  checked_on: "2026-12-30",
  is_shown: true,
  ...over,
});

const shown = (...rows: Partial<AccreditationRow>[]) =>
  toShownAccreditations(rows.map(row));

describe("which rows of the record the site may show", () => {
  it("shows a verified row with its reference", () => {
    expect(shown({})).toHaveLength(1);
  });

  it("shows an owner-confirmed row only with a recorded reference", () => {
    expect(shown({ status: "owner_confirmed" })).toHaveLength(1);
    expect(shown({ status: "owner_confirmed", reference: null })).toEqual([]);
    expect(shown({ status: "owner_confirmed", reference: "  " })).toEqual([]);
  });

  it("shows nothing for claimed, none, an unknown status or no status", () => {
    for (const status of ["claimed", "none", "pending", "", null])
      expect(shown({ status })).toEqual([]);
  });

  it("shows nothing for a row the database does not mark as shown, whatever its status", () => {
    expect(shown({ is_shown: false })).toEqual([]);
    expect(shown({ is_shown: null })).toEqual([]);
  });

  it("shows a CQC row only when the registration covers testing", () => {
    expect(shown({ scheme: "cqc", covers_testing: true })).toHaveLength(1);
    expect(shown({ scheme: "cqc", covers_testing: false })).toEqual([]);
    expect(shown({ scheme: "cqc", covers_testing: null })).toEqual([]);
  });

  it("drops a row with an unknown scheme or no provider", () => {
    expect(shown({ scheme: "mhra" })).toEqual([]);
    expect(shown({ provider_id: null })).toEqual([]);
    expect(toShownAccreditations(null)).toEqual([]);
  });

  it("turns only an https address into a link", () => {
    const [kept] = shown({
      register_url: "https://www.ukas.com/download-schedule/27641/Medical",
      evidence_url: "javascript:alert(1)",
    });
    expect(kept.registerUrl).toBe(
      "https://www.ukas.com/download-schedule/27641/Medical",
    );
    expect(kept.evidenceUrl).toBeNull();
    expect(
      shown({ register_url: "http://ukas.com" })[0].registerUrl,
    ).toBeNull();
    expect(
      shown({ register_url: 'https://ukas.com/"onmouseover="x' })[0]
        .registerUrl,
    ).toBeNull();
  });
});

describe("the badge wording", () => {
  it("says UKAS about the laboratory, never about the test", () => {
    expect(accreditationBadges(shown({}))).toEqual([
      {
        key: "laboratory",
        short: "UKAS lab",
        label: "UKAS-accredited laboratory",
      },
    ]);
  });

  it("names a partner laboratory as a partner", () => {
    expect(accreditationBadges(shown({ holder_is_partner: true }))).toEqual([
      {
        key: "laboratory",
        short: "UKAS partner lab",
        label: "Analysed by a UKAS-accredited partner laboratory",
      },
    ]);
  });

  it("makes one laboratory badge from the UKAS and ISO 15189 rows", () => {
    const badges = accreditationBadges(
      shown(
        {},
        { scheme: "iso15189" },
        { scheme: "cqc", covers_testing: true },
      ),
    );
    expect(badges.map((badge) => badge.short)).toEqual([
      "UKAS lab",
      "CQC registered",
    ]);
  });

  it("words an ISO 15189 row on its own as the laboratory's", () => {
    expect(accreditationBadges(shown({ scheme: "iso15189" }))[0].label).toBe(
      "Laboratory accredited to ISO 15189",
    );
    expect(
      accreditationBadges(
        shown({ scheme: "iso15189", holder_is_partner: true }),
      )[0].label,
    ).toBe("Analysed by a partner laboratory accredited to ISO 15189");
  });

  it("words the CQC as a registration, and a partner's as a partner's", () => {
    expect(
      accreditationBadges(shown({ scheme: "cqc", covers_testing: true }))[0],
    ).toEqual({
      key: "cqc",
      short: "CQC registered",
      label: "Registered with the Care Quality Commission (CQC)",
    });
    expect(
      accreditationBadges(
        shown({ scheme: "cqc", covers_testing: true, holder_is_partner: true }),
      )[0].label,
    ).toBe("Uses a partner registered with the Care Quality Commission (CQC)");
  });

  it("gives no badge when the record shows nothing", () => {
    expect(accreditationBadges([])).toEqual([]);
    expect(
      accreditationBadges(
        shown({ status: "claimed" }, { scheme: "cqc", status: "none" }),
      ),
    ).toEqual([]);
  });
});

describe("the detail lines", () => {
  it("name the laboratory, the reference and the date, and say once what UKAS covers", () => {
    const [laboratory] = accreditationDetails(
      shown(
        {
          holder_name: "Inuvi Diagnostics Limited",
          holder_is_partner: true,
          reference: "10641",
          register_url: "https://www.ukas.com/download-schedule/10641/Medical/",
          evidence_url: "https://www.medichecks.com/pages/our-laboratories",
        },
        { scheme: "iso15189", reference: "10641", holder_is_partner: true },
      ),
    );
    expect(laboratory.label).toBe(
      "Analysed by a UKAS-accredited partner laboratory",
    );
    expect(laboratory.facts).toEqual([
      { term: "Partner laboratory", value: "Inuvi Diagnostics Limited" },
      { term: "Standard", value: "ISO 15189" },
      { term: "UKAS reference", value: "10641" },
      { term: "Checked", value: "30/12/2026" },
    ]);
    expect(laboratory.links).toEqual([
      {
        text: "UKAS schedule",
        href: "https://www.ukas.com/download-schedule/10641/Medical/",
      },
      {
        text: "Source",
        href: "https://www.medichecks.com/pages/our-laboratories",
      },
    ]);
    expect(laboratory.note).toMatch(/published schedule/);
    expect(laboratory.note.match(/schedule/g)).toHaveLength(2);
  });

  it("say the laboratory is the provider's own only when the record says so", () => {
    const own = accreditationDetails(shown({ holder_is_partner: false }))[0];
    expect(own.facts[0]).toEqual({
      term: "Laboratory",
      value: "The provider's own laboratory",
    });
    const unstated = accreditationDetails(shown({}))[0];
    expect(unstated.facts.map((fact) => fact.term)).toEqual([
      "UKAS reference",
      "Checked",
    ]);
  });

  it("print the reference as the record wrote it, and the scope note when there is one", () => {
    const [cqc] = accreditationDetails(
      shown({
        scheme: "cqc",
        covers_testing: true,
        holder_name: "Randox Health London Ltd",
        holder_is_partner: false,
        reference: "Provider ID 1-2087566821",
        scope_note: "Clinics in England",
        checked_on: null,
      }),
    );
    expect(cqc.facts).toEqual([
      { term: "Registered name", value: "Randox Health London Ltd" },
      { term: "CQC reference", value: "Provider ID 1-2087566821" },
      { term: "Covers", value: "Clinics in England" },
    ]);
    expect(cqc.links).toEqual([]);
  });

  it("give one link when the record holds the same address twice", () => {
    const address = "https://www.cqc.org.uk/provider/1-1";
    const [detail] = accreditationDetails(
      shown({ register_url: address, evidence_url: address }),
    );
    expect(detail.links.map((link) => link.href)).toEqual([address]);
  });

  it("never say that something could not be confirmed", () => {
    const everyWord = JSON.stringify([
      accreditationDetails(
        shown(
          {},
          { scheme: "cqc", covers_testing: true },
          { scheme: "iso15189" },
        ),
      ),
      accreditationDetails(
        shown({ scheme: "iso15189", holder_is_partner: true }),
      ),
      accreditationBadges(shown({ holder_is_partner: true })),
    ]);
    expect(everyWord).not.toMatch(
      /could not|cannot confirm|unverified|not confirmed|claimed|unconfirmed/i,
    );
  });
});

describe("reading the record for one provider", () => {
  const record = shown(
    { provider_id: "randox" },
    { provider_id: "sports-blood-tests" },
    { provider_id: "goodbody-clinic", scheme: "cqc", covers_testing: true },
  );

  it("finds a provider by an alias of its id", () => {
    expect(accreditationsFor(record, "randox-health")).toHaveLength(1);
    expect(accreditationsFor(record, "edge")).toHaveLength(1);
    expect(accreditationsFor(record, "Randox")).toHaveLength(1);
  });

  it("gives nothing for a provider with no shown row, and nothing without a record", () => {
    expect(accreditationsFor(record, "lola-health")).toEqual([]);
    expect(accreditationsFor(undefined, "randox")).toEqual([]);
    expect(accreditationsFor(record, null)).toEqual([]);
  });

  it("counts the providers with each badge from the record", () => {
    expect(accreditationCounts(record)).toEqual({ ukas: 2, cqc: 1 });
    expect(accreditationCounts([])).toEqual({ ukas: 0, cqc: 0 });
    expect(accreditationCounts(undefined)).toEqual({ ukas: 0, cqc: 0 });
    // One provider, however many of its rows are shown.
    expect(accreditationCounts(shown({}, { scheme: "iso15189" })).ukas).toBe(1);
    // An ISO 15189 row alone is not a UKAS accreditation.
    expect(accreditationCounts(shown({ scheme: "iso15189" })).ukas).toBe(0);
  });

  it("words the counts, and says nothing about a scheme the record shows for nobody", () => {
    expect(accreditationCountLines({ ukas: 4, cqc: 5 })).toEqual([
      "4 providers use a UKAS-accredited laboratory",
      "5 providers are registered with the CQC",
    ]);
    expect(accreditationCountLines({ ukas: 1, cqc: 1 })).toEqual([
      "1 provider uses a UKAS-accredited laboratory",
      "1 provider is registered with the CQC",
    ]);
    expect(accreditationCountLines({ ukas: 0, cqc: 2 })).toEqual([
      "2 providers are registered with the CQC",
    ]);
    expect(accreditationCountLines({ ukas: 0, cqc: 0 })).toEqual([]);
  });
});

describe("formatRecordDate", () => {
  it("writes a date the British way", () => {
    expect(formatRecordDate("2026-08-13")).toBe("13/08/2026");
    expect(formatRecordDate("2026-08-13T00:00:00Z")).toBe("13/08/2026");
  });
  it("gives nothing for text that is not a date", () => {
    expect(formatRecordDate("soon")).toBeNull();
    expect(formatRecordDate(null)).toBeNull();
  });
});
