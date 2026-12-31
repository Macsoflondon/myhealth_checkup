/**
 * What the site says about a provider's laboratory accreditation and care
 * regulator registration. Every word comes from one database record,
 * public.provider_accreditations, read through useProviderAccreditations().
 *
 * A row is shown only when its status is "verified", or "owner_confirmed"
 * with a recorded reference, and for the CQC only when the registration
 * covers testing. Anything else shows nothing: no badge, no sentence.
 */
import { normalizeProviderId } from "@/constants/providers";

export type AccreditationScheme = "ukas" | "iso15189" | "cqc";

const SCHEMES: readonly AccreditationScheme[] = ["ukas", "iso15189", "cqc"];

/** The columns a visitor may read (see the table's grants). */
export const ACCREDITATION_COLUMNS =
  "provider_id, scheme, status, holder_name, holder_is_partner, reference, register_url, evidence_url, scope_note, covers_testing, checked_on, is_shown";

/** One row as the database returns it. */
export interface AccreditationRow {
  provider_id: string | null;
  scheme: string | null;
  status: string | null;
  holder_name: string | null;
  holder_is_partner: boolean | null;
  reference: string | null;
  register_url: string | null;
  evidence_url: string | null;
  scope_note: string | null;
  covers_testing: boolean | null;
  checked_on: string | null;
  is_shown: boolean | null;
}

/** One row the site may show. */
export interface ProviderAccreditation {
  providerId: string;
  scheme: AccreditationScheme;
  /** The provider, or the laboratory or clinic that holds it. Null when not recorded. */
  holderName: string | null;
  /** True for a partner, false for the provider's own, null when not stated. */
  holderIsPartner: boolean | null;
  reference: string;
  registerUrl: string | null;
  evidenceUrl: string | null;
  scopeNote: string | null;
  /** YYYY-MM-DD. */
  checkedOn: string | null;
}

const text = (value: string | null | undefined): string | null => {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
};

/** Only an https address is ever turned into a link. */
const httpsUrl = (value: string | null | undefined): string | null => {
  const address = text(value);
  return address && /^https:\/\/[^\s"'<>]+$/.test(address) ? address : null;
};

/**
 * The rows the site may show. The database already hides the rest from a
 * visitor. The rule is applied here again, so a row that reached the browser
 * by any other path still shows nothing.
 */
export function toShownAccreditations(
  rows: readonly AccreditationRow[] | null | undefined,
): ProviderAccreditation[] {
  return (rows ?? []).flatMap((row) => {
    const scheme = SCHEMES.find((known) => known === row.scheme);
    const providerId = text(row.provider_id);
    const reference = text(row.reference);
    if (!scheme || !providerId || !reference) return [];
    if (row.is_shown !== true) return [];
    if (row.status !== "verified" && row.status !== "owner_confirmed")
      return [];
    if (scheme === "cqc" && row.covers_testing !== true) return [];
    return [
      {
        providerId,
        scheme,
        holderName: text(row.holder_name),
        holderIsPartner:
          typeof row.holder_is_partner === "boolean"
            ? row.holder_is_partner
            : null,
        reference,
        registerUrl: httpsUrl(row.register_url),
        evidenceUrl: httpsUrl(row.evidence_url),
        scopeNote: text(row.scope_note),
        checkedOn: text(row.checked_on),
      },
    ];
  });
}

/** The shown rows of one provider. Empty when there are none. */
export function accreditationsFor(
  record: readonly ProviderAccreditation[] | null | undefined,
  providerId: string | null | undefined,
): ProviderAccreditation[] {
  if (!record || !providerId) return [];
  const id = normalizeProviderId(providerId);
  return record.filter((row) => row.providerId === id);
}

export interface AccreditationBadge {
  key: "laboratory" | "cqc";
  /** A few words for a card or a table cell. */
  short: string;
  /** The full phrase. It is about the laboratory or the provider, never the test. */
  label: string;
}

const laboratoryBadge = (
  row: ProviderAccreditation,
): Pick<AccreditationBadge, "short" | "label"> => {
  const partner = row.holderIsPartner === true;
  if (row.scheme === "ukas")
    return partner
      ? {
          short: "UKAS partner lab",
          label: "Analysed by a UKAS-accredited partner laboratory",
        }
      : { short: "UKAS lab", label: "UKAS-accredited laboratory" };
  return partner
    ? {
        short: "ISO 15189 partner lab",
        label: "Analysed by a partner laboratory accredited to ISO 15189",
      }
    : {
        short: "ISO 15189 lab",
        label: "Laboratory accredited to ISO 15189",
      };
};

const cqcBadge = (
  row: ProviderAccreditation,
): Pick<AccreditationBadge, "short" | "label"> =>
  row.holderIsPartner === true
    ? {
        short: "CQC partner",
        label:
          "Uses a partner registered with the Care Quality Commission (CQC)",
      }
    : {
        short: "CQC registered",
        label: "Registered with the Care Quality Commission (CQC)",
      };

/** The laboratory row a badge is built from: UKAS first, then ISO 15189. */
const laboratoryRow = (
  rows: readonly ProviderAccreditation[],
): ProviderAccreditation | undefined =>
  rows.find((row) => row.scheme === "ukas") ??
  rows.find((row) => row.scheme === "iso15189");

/**
 * The badges of one provider, from its shown rows. UKAS accredits a medical
 * laboratory to ISO 15189, so the two rows make one laboratory badge.
 */
export function accreditationBadges(
  rows: readonly ProviderAccreditation[],
): AccreditationBadge[] {
  const badges: AccreditationBadge[] = [];
  const laboratory = laboratoryRow(rows);
  if (laboratory)
    badges.push({ key: "laboratory", ...laboratoryBadge(laboratory) });
  const cqc = rows.find((row) => row.scheme === "cqc");
  if (cqc) badges.push({ key: "cqc", ...cqcBadge(cqc) });
  return badges;
}

/** 2026-08-13 as 13/08/2026. Null when the text is not a date. */
export function formatRecordDate(
  value: string | null | undefined,
): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : null;
}

export interface AccreditationDetail extends AccreditationBadge {
  /** What the record holds, as term and value pairs. */
  facts: { term: string; value: string }[];
  /** The register entry and the page that ties the provider to it. */
  links: { text: string; href: string }[];
  /** One plain sentence on what the scheme covers. */
  note: string;
}

const UKAS_NOTE =
  "UKAS accredits a laboratory for the tests on its published schedule. The accreditation does not cover a test outside that schedule.";
const ISO_NOTE =
  "The accreditation covers the tests on the laboratory's schedule. It does not cover a test outside that schedule.";
const CQC_NOTE = "The CQC regulates health and care services in England.";

const links = (
  row: ProviderAccreditation,
  registerText: string,
): AccreditationDetail["links"] => [
  ...(row.registerUrl ? [{ text: registerText, href: row.registerUrl }] : []),
  // One address gives one link, even when the record holds it twice.
  ...(row.evidenceUrl && row.evidenceUrl !== row.registerUrl
    ? [{ text: "Source", href: row.evidenceUrl }]
    : []),
];

const closingFacts = (
  row: ProviderAccreditation,
): AccreditationDetail["facts"] => {
  const checked = formatRecordDate(row.checkedOn);
  return [
    ...(row.scopeNote ? [{ term: "Covers", value: row.scopeNote }] : []),
    ...(checked ? [{ term: "Checked", value: checked }] : []),
  ];
};

const laboratoryDetail = (
  rows: readonly ProviderAccreditation[],
): AccreditationDetail | null => {
  const row = laboratoryRow(rows);
  if (!row) return null;
  const ukas = row.scheme === "ukas";
  const holder: AccreditationDetail["facts"] = row.holderName
    ? [
        {
          term:
            row.holderIsPartner === true ? "Partner laboratory" : "Laboratory",
          value: row.holderName,
        },
      ]
    : row.holderIsPartner === false
      ? [{ term: "Laboratory", value: "The provider's own laboratory" }]
      : [];
  return {
    key: "laboratory",
    ...laboratoryBadge(row),
    facts: [
      ...holder,
      ...(ukas && rows.some((other) => other.scheme === "iso15189")
        ? [{ term: "Standard", value: "ISO 15189" }]
        : []),
      { term: ukas ? "UKAS reference" : "Reference", value: row.reference },
      ...closingFacts(row),
    ],
    links: links(row, ukas ? "UKAS schedule" : "Register entry"),
    note: ukas ? UKAS_NOTE : ISO_NOTE,
  };
};

const cqcDetail = (
  rows: readonly ProviderAccreditation[],
): AccreditationDetail | null => {
  const row = rows.find((candidate) => candidate.scheme === "cqc");
  if (!row) return null;
  return {
    key: "cqc",
    ...cqcBadge(row),
    facts: [
      ...(row.holderName
        ? [
            {
              term:
                row.holderIsPartner === true
                  ? "Registered partner"
                  : "Registered name",
              value: row.holderName,
            },
          ]
        : []),
      { term: "CQC reference", value: row.reference },
      ...closingFacts(row),
    ],
    links: links(row, "CQC register entry"),
    note: CQC_NOTE,
  };
};

/** The detail lines of one provider: the laboratory first, then the CQC. */
export function accreditationDetails(
  rows: readonly ProviderAccreditation[],
): AccreditationDetail[] {
  return [laboratoryDetail(rows), cqcDetail(rows)].flatMap((detail) =>
    detail ? [detail] : [],
  );
}

export interface AccreditationCounts {
  /** Providers the record shows with a UKAS-accredited laboratory. */
  ukas: number;
  /** Providers the record shows with a CQC registration that covers testing. */
  cqc: number;
}

/** How many providers the record shows with each badge. Counted, never typed. */
export function accreditationCounts(
  record: readonly ProviderAccreditation[] | null | undefined,
): AccreditationCounts {
  const ukas = new Set<string>();
  const cqc = new Set<string>();
  for (const row of record ?? []) {
    if (row.scheme === "cqc") cqc.add(row.providerId);
    if (row.scheme === "ukas") ukas.add(row.providerId);
  }
  return { ukas: ukas.size, cqc: cqc.size };
}

/**
 * The counts as sentences, for a page that speaks about the providers as a
 * group. A count of none gives no sentence, so nothing is said about a
 * scheme the record shows for nobody, or while the record is unread.
 */
export function accreditationCountLines(counts: AccreditationCounts): string[] {
  const lines: string[] = [];
  if (counts.ukas > 0)
    lines.push(
      `${counts.ukas} ${counts.ukas === 1 ? "provider uses" : "providers use"} a UKAS-accredited laboratory`,
    );
  if (counts.cqc > 0)
    lines.push(
      `${counts.cqc} ${counts.cqc === 1 ? "provider is" : "providers are"} registered with the CQC`,
    );
  return lines;
}
