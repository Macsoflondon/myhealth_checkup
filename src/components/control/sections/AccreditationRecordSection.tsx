import type { ReactNode } from "react";
import type { AccreditationRecordRow } from "@/api/supabase/accreditationRecord.api";
import { DataTable, StatusPill, type StatusTone } from "@/components/os/ui";
import { useAccreditationRecord } from "@/hooks/os/use-accreditation-record";
import { formatDate, formatInt, providerName } from "@/lib/os/format";
import {
  accreditationBadges,
  toShownAccreditations,
} from "@/lib/provider-accreditation";
import { ReadState } from "../read-state";
import { SectionShell } from "../SectionShell";

/**
 * What backs each badge on the site, read only. The record changes through a
 * migration, so this page has no form and no button.
 *
 * Whether a row is shown is the database's answer (is_shown). The words a
 * visitor reads are built by the same functions the public pages call, so
 * this page cannot disagree with them.
 */
export default function AccreditationRecordSection() {
  const record = useAccreditationRecord();
  return (
    <SectionShell title="Accreditation record">
      <div className="space-y-6">
        <p className="max-w-prose text-sm text-muted-foreground">
          The site shows a badge for an entry matched to the public register, or
          signed off by the owner with a reference. A CQC entry also needs a
          registration that covers testing. A claim alone shows nothing.
        </p>
        <ReadState query={record} what="The accreditation record" rows={9}>
          {(rows) => <Record rows={rows} />}
        </ReadState>
      </div>
    </SectionShell>
  );
}

const SCHEME_NAMES: Record<string, string> = {
  ukas: "UKAS accreditation",
  iso15189: "ISO 15189",
  cqc: "CQC registration",
};
const schemeName = (scheme: string): string =>
  SCHEME_NAMES[scheme] ?? "A scheme this page does not know";

const STATUS: Record<string, { label: string; tone: StatusTone }> = {
  verified: { label: "Matched to the register", tone: "ok" },
  owner_confirmed: { label: "Signed off by the owner", tone: "ok" },
  claimed: { label: "Claimed by the provider", tone: "idle" },
  none: { label: "Nothing held", tone: "idle" },
};
/** The record holds no row for this provider and scheme. */
const NO_ENTRY = { label: "No entry", tone: "warn" } as const;
const UNKNOWN_STATUS = {
  label: "A status this page does not know",
  tone: "warn",
} as const;

const statusOf = (row: AccreditationRecordRow) =>
  row.status === null ? NO_ENTRY : (STATUS[row.status] ?? UNKNOWN_STATUS);

/** Why a row shows no badge, in the words of the rule that stops it. */
function whyNotShown(row: AccreditationRecordRow): string {
  if (row.status === null) return "The record holds no entry.";
  if (row.status === "none") return "Nothing is held.";
  if (row.status === "claimed") return "A claim needs a register match.";
  if (row.status === "owner_confirmed" && !row.reference)
    return "A sign-off needs a reference.";
  if (row.scheme === "cqc" && row.covers_testing !== true)
    return "The registration is not recorded as covering testing.";
  return "";
}

const DASH = "–";

/** Only an https address becomes a link, as on the public pages. */
const httpsUrl = (value: string | null): string | null =>
  value && /^https:\/\/[^\s"'<>]+$/.test(value.trim()) ? value.trim() : null;

function Linked({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="block underline underline-offset-2"
    >
      {children}
    </a>
  );
}

function heldBy(row: AccreditationRecordRow): ReactNode {
  const whose =
    row.holder_is_partner === true
      ? "A partner"
      : row.holder_is_partner === false
        ? "The provider's own"
        : null;
  if (!row.holder_name && !whose) return DASH;
  return (
    <span className="block min-w-40">
      {row.holder_name ?? "Not named"}
      {whose && (
        <span className="block text-xs text-muted-foreground">{whose}</span>
      )}
    </span>
  );
}

function covers(row: AccreditationRecordRow): ReactNode {
  const testing =
    row.scheme !== "cqc"
      ? null
      : row.covers_testing === true
        ? "Testing"
        : row.covers_testing === false
          ? "Not testing"
          : "Not stated";
  if (!testing && !row.scope_note) return DASH;
  return (
    <span className="block min-w-32">
      {testing}
      {row.scope_note && (
        <span className="block text-xs text-muted-foreground">
          {row.scope_note}
        </span>
      )}
    </span>
  );
}

function readIt(row: AccreditationRecordRow): ReactNode {
  const register = httpsUrl(row.register_url);
  const evidence = httpsUrl(row.evidence_url);
  if (!register && !evidence) return DASH;
  return (
    <span className="block min-w-28 space-y-1 text-xs">
      {register && <Linked href={register}>Register entry</Linked>}
      {evidence && <Linked href={evidence}>Page that names the holder</Linked>}
    </span>
  );
}

/** One note for each distinct wording, with the schemes it was written for. */
function notes(
  rows: readonly AccreditationRecordRow[],
): { schemes: string; note: string }[] {
  const byNote = new Map<string, string[]>();
  for (const row of rows) {
    const note = row.note?.trim();
    if (!note) continue;
    byNote.set(note, [...(byNote.get(note) ?? []), schemeName(row.scheme)]);
  }
  return [...byNote].map(([note, schemes]) => ({
    schemes: schemes.join(" and "),
    note,
  }));
}

function Provider({ rows }: { rows: readonly AccreditationRecordRow[] }) {
  const first = rows[0]!;
  // The public pages' own rules and wording, fed the rows the site would get.
  const badges = accreditationBadges(toShownAccreditations(rows));
  const researchFile = rows.find((row) => row.research_source)?.research_source;
  const recorded = notes(rows);
  return (
    <section
      aria-label={providerName(first.provider_id)}
      className="rounded-xl border bg-card p-4"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-sm font-semibold">
          {providerName(first.provider_id)}
        </h2>
        <p className="text-xs text-muted-foreground">
          {formatInt(first.listed_tests)} listed{" "}
          {first.listed_tests === 1 ? "test" : "tests"}
        </p>
      </header>
      <p className="mt-1 text-sm">
        <span className="text-muted-foreground">Visitors see: </span>
        {badges.length > 0
          ? badges.map((badge) => badge.label).join(". ")
          : "no badge"}
      </p>

      <div className="mt-3">
        <DataTable
          columns={[
            { key: "scheme", label: "Scheme" },
            { key: "status", label: "Status" },
            { key: "site", label: "On the site" },
            { key: "holder", label: "Held by" },
            { key: "reference", label: "Reference" },
            { key: "covers", label: "Covers" },
            { key: "checked", label: "Checked" },
            { key: "links", label: "Where to read it" },
          ]}
          rows={rows.map((row) => {
            const status = statusOf(row);
            const reason = row.is_shown ? "" : whyNotShown(row);
            return {
              key: row.scheme,
              cells: {
                scheme: (
                  <span className="whitespace-nowrap">
                    {schemeName(row.scheme)}
                  </span>
                ),
                status: (
                  <StatusPill tone={status.tone}>{status.label}</StatusPill>
                ),
                site: (
                  <span className="block min-w-40 space-y-1">
                    <StatusPill tone={row.is_shown ? "ok" : "idle"}>
                      {row.is_shown ? "Shown" : "Not shown"}
                    </StatusPill>
                    {reason && (
                      <span className="block text-xs text-muted-foreground">
                        {reason}
                      </span>
                    )}
                  </span>
                ),
                holder: heldBy(row),
                reference: row.reference ?? DASH,
                covers: covers(row),
                checked: (
                  <span className="whitespace-nowrap">
                    {formatDate(row.checked_on)}
                  </span>
                ),
                links: readIt(row),
              },
            };
          })}
        />
      </div>

      {(recorded.length > 0 || researchFile) && (
        <dl className="mt-3 space-y-2 border-t pt-3 text-xs">
          {recorded.map(({ schemes, note }) => (
            <div key={note}>
              <dt className="font-medium">Research note, {schemes}</dt>
              <dd className="mt-0.5 break-words text-muted-foreground">
                {note}
              </dd>
            </div>
          ))}
          {researchFile && (
            <div>
              <dt className="font-medium">Research file</dt>
              <dd className="mt-0.5 break-all text-muted-foreground">
                {researchFile}
              </dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

function Record({ rows }: { rows: readonly AccreditationRecordRow[] }) {
  // The database sends the rows in provider name order, three for each.
  const providers = new Map<string, AccreditationRecordRow[]>();
  for (const row of rows)
    providers.set(row.provider_id, [
      ...(providers.get(row.provider_id) ?? []),
      row,
    ]);

  if (providers.size === 0)
    return (
      <p className="py-4 text-center text-xs text-muted-foreground">
        No provider is on this copy of the database.
      </p>
    );

  return (
    <div className="space-y-4">
      {[...providers].map(([providerId, providerRows]) => (
        <Provider key={providerId} rows={providerRows} />
      ))}
      <p className="text-xs text-muted-foreground">
        A dash means nothing is recorded. Research notes stay on this page and
        never reach the site. The record changes through a database update, not
        from here.
      </p>
    </div>
  );
}
