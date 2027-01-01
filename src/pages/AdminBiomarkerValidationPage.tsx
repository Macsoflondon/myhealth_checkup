import { useId, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import {
  BIOMARKER_GAP_KINDS,
  type BiomarkerGap,
  type BiomarkerGapKind,
} from "@/api/supabase/biomarkerAudit.api";
import { ReadState } from "@/components/control/read-state";
import { StatCard } from "@/components/control/SectionShell";
import { EmptyState, StatusPill } from "@/components/os/ui";
import { BusyButton } from "@/components/control/busy-button";
import { useBiomarkerGaps } from "@/hooks/os/use-biomarker-gaps";
import { formatDateTimeYear, providerName } from "@/lib/os/format";
import { countLabel } from "@/lib/count-label";

const KINDS: Record<BiomarkerGapKind, { label: string; help: string }> = {
  no_list: {
    label: "No list",
    help: "The test page names no biomarkers.",
  },
  count_mismatch: {
    label: "Count and list differ",
    help: "The number we show is not the length of the list.",
  },
  placeholder_label: {
    label: "Placeholder only",
    help: 'The only entry is text such as "1 Biomarker".',
  },
  unresolved_labels: {
    label: "Names we do not know",
    help: "A name is not in our biomarker library, so it has no page.",
  },
};

const names = (list: readonly string[]): string => list.join(", ");

/** What is wrong with one test, in a sentence. */
function explain(gap: BiomarkerGap): string {
  const count = gap.count ?? 0;
  switch (gap.kind) {
    case "no_list":
      return count > 0
        ? `We show ${countLabel(count, "biomarker")} and name none of them.`
        : "We hold no list and no count for this test.";
    case "placeholder_label":
      return `The list holds only: ${names(gap.list)}.`;
    case "count_mismatch":
      return `We show ${count} and name ${gap.list.length}.`;
    case "unresolved_labels":
      return gap.unknownNames.length > 0
        ? `Not in the library: ${names(gap.unknownNames)}.`
        : "A name on this test is not in the library.";
  }
}

export default function AdminBiomarkerValidationPage() {
  const gaps = useBiomarkerGaps();
  const [provider, setProvider] = useState("all");
  const [kind, setKind] = useState<BiomarkerGapKind | "all">("all");
  const id = useId();

  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted-foreground">
        Listed tests whose own biomarker list has a gap. Biomarker audit shows
        where our list differs from the provider&apos;s page.
      </p>
      <ReadState query={gaps} what="The biomarker gaps" rows={6}>
        {(rows) => {
          const shown = rows.filter(
            (row) =>
              (provider === "all" || row.providerId === provider) &&
              (kind === "all" || row.kind === kind),
          );
          const providers = [...new Set(rows.map((row) => row.providerId))]
            .map((value) => ({ value, name: providerName(value) }))
            .sort((a, b) => a.name.localeCompare(b.name));
          return (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                <StatCard
                  label="Tests with a gap"
                  value={rows.length}
                  tone={rows.length > 0 ? "warn" : "good"}
                />
                {BIOMARKER_GAP_KINDS.map((k) => (
                  <StatCard
                    key={k}
                    label={KINDS[k].label}
                    value={rows.filter((row) => row.kind === k).length}
                    hint={KINDS[k].help}
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
                <div className="min-w-0 flex-1 basis-40">
                  <label
                    htmlFor={`${id}-provider`}
                    className="mb-1 block text-xs font-semibold"
                  >
                    Provider
                  </label>
                  <select
                    id={`${id}-provider`}
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    className="h-10 w-full rounded border bg-background px-3 text-sm"
                  >
                    <option value="all">All providers</option>
                    {providers.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0 flex-1 basis-40">
                  <label
                    htmlFor={`${id}-kind`}
                    className="mb-1 block text-xs font-semibold"
                  >
                    Gap
                  </label>
                  <select
                    id={`${id}-kind`}
                    value={kind}
                    onChange={(e) =>
                      setKind(e.target.value as BiomarkerGapKind | "all")
                    }
                    className="h-10 w-full rounded border bg-background px-3 text-sm"
                  >
                    <option value="all">All gaps</option>
                    {BIOMARKER_GAP_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {KINDS[k].label}
                      </option>
                    ))}
                  </select>
                </div>
                <BusyButton
                  variant="outline"
                  className="h-10"
                  onClick={() => void gaps.refetch()}
                  busy={gaps.isFetching}
                >
                  <RefreshCw
                    className={gaps.isFetching ? "animate-spin" : undefined}
                    aria-hidden
                  />
                  Refresh
                </BusyButton>
                <p className="text-sm text-muted-foreground" role="status">
                  {shown.length} of {rows.length} shown
                </p>
              </div>

              {rows.length === 0 ? (
                <EmptyState title="No gaps">
                  Every listed test names its biomarkers, and each count matches
                  its list.
                </EmptyState>
              ) : shown.length === 0 ? (
                <EmptyState title="No test matches these filters" />
              ) : (
                <ul className="divide-y rounded-xl border bg-card">
                  {shown.map((row) => (
                    <li key={row.id} className="space-y-1.5 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h2 className="min-w-0 break-words font-semibold">
                          {row.testName}
                        </h2>
                        <StatusPill tone="warn">
                          {KINDS[row.kind].label}
                        </StatusPill>
                      </div>
                      <p className="break-words text-sm">{explain(row)}</p>
                      <p className="text-xs text-muted-foreground">
                        {providerName(row.providerId)}
                        {row.category ? ` · ${row.category}` : ""} · row updated{" "}
                        {formatDateTimeYear(row.updatedAt)}
                      </p>
                      {row.url && (
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 break-all text-xs underline underline-offset-2"
                        >
                          <ExternalLink
                            className="h-3 w-3 shrink-0"
                            aria-hidden
                          />
                          Provider&apos;s page
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        }}
      </ReadState>
    </div>
  );
}
