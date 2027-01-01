import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FlaskConical } from "lucide-react";
import { toast } from "sonner";
import {
  fetchArchivedAudit,
  fetchBiomarkerAudit,
  type BiomarkerAudit,
} from "@/api/supabase/biomarkerAudit.api";
import type { PriceSyncStatusRow } from "@/api/supabase/priceSync.api";
import { ConfirmButton } from "@/components/control/confirm-button";
import { ReadState } from "@/components/control/read-state";
import {
  DataTable,
  EmptyState,
  KpiGrid,
  KpiTile,
  Panel,
  StatusPill,
} from "@/components/os/ui";
import {
  usePriceSyncStatus,
  useRequestPriceSync,
} from "@/hooks/os/use-price-sync";
import { applyProviderBiomarkerList } from "@/lib/admin/biomarker-apply.functions";
import { actionErrorText } from "@/lib/admin/read-error";
import { sameNames } from "@/lib/admin/biomarker-audit-rules";
import {
  AUDIT_WINDOW_HOURS,
  onlyIn,
  type BiomarkerDifference,
  type ProviderComparison,
} from "@/lib/admin/biomarker-comparison";
import {
  formatDate,
  formatDateTimeYear,
  formatInt,
  formatShare,
  providerName,
} from "@/lib/os/format";

const AUDIT_KEY = ["control", "biomarker-audit"] as const;
const ALL = "all";

const plural = (n: number, one: string, many = `${one}s`): string =>
  `${formatInt(n)} ${n === 1 ? one : many}`;

export default function AdminBiomarkerAuditPage() {
  const sync = usePriceSyncStatus();
  const providers = useMemo(
    () => (sync.data ?? []).map((row) => row.provider_id),
    [sync.data],
  );
  const queued = (sync.data ?? []).some((row) => row.queued_jobs > 0);
  const audit = useQuery({
    queryKey: [...AUDIT_KEY, providers],
    queryFn: () => fetchBiomarkerAudit(providers),
    enabled: providers.length > 0,
    staleTime: 0,
    refetchInterval: queued ? 30_000 : 5 * 60_000,
  });

  return (
    <div className="space-y-6">
      <p className="max-w-prose text-sm text-muted-foreground">
        Every price sync reads the provider's own page and compares its
        biomarkers with the list we show. When the page names other biomarkers,
        the sync stores the page's list and the change log keeps ours. A
        difference it cannot settle is shown here for you to decide.
      </p>
      <ReadState query={sync} what="The price sync status" rows={8}>
        {(rows) =>
          rows.length === 0 ? (
            <EmptyState title="No provider has a price sync on this copy of the database" />
          ) : (
            <ReadState query={audit} what="The comparison" rows={8}>
              {(data) => <AuditBody sync={rows} audit={data} />}
            </ReadState>
          )
        }
      </ReadState>
      <ArchivedAudits />
    </div>
  );
}

function AuditBody({
  sync,
  audit,
}: {
  sync: PriceSyncStatusRow[];
  audit: BiomarkerAudit;
}) {
  const request = useRequestPriceSync();
  const active = sync.reduce((sum, row) => sum + row.active_tests, 0);
  const sum = (
    key: "compared" | "match" | "differ" | "unreadable" | "filled",
  ) => audit.providers.reduce((total, p) => total + p[key], 0);
  const compared = sum("compared");
  const byId = new Map(sync.map((row) => [row.provider_id, row]));

  return (
    <>
      <KpiGrid>
        <KpiTile
          label="Tests compared"
          value={
            compared > 0
              ? `${formatInt(compared)} of ${formatInt(active)}`
              : "None yet"
          }
          hint={
            compared > 0
              ? "In the latest sync of each provider"
              : "The next price sync makes the first comparison"
          }
        />
        <KpiTile
          label="Lists that match"
          value={compared > 0 ? formatInt(sum("match")) : "–"}
          hint={
            compared > 0
              ? `${formatShare(sum("match") / compared, 0)} of the tests compared`
              : "Nothing compared yet"
          }
        />
        <KpiTile
          label="Lists that differ"
          value={compared > 0 ? formatInt(sum("differ")) : "–"}
          hint={
            compared > 0
              ? "Listed below with both versions"
              : `${plural(audit.differences.length, "difference")} flagged by older syncs`
          }
        />
        <KpiTile
          label="Not compared"
          value={formatInt(Math.max(0, active - compared))}
          hint={
            compared > 0
              ? `${plural(sum("unreadable"), "test")} listed below with the reason, ${plural(sum("filled"), "empty list")} filled`
              : "Not a match and not a fault: nothing has been compared"
          }
        />
      </KpiGrid>

      <Panel
        title="By provider"
        subtitle="Medichecks publishes only a number of biomarkers, so its check compares counts."
        source={{
          label: "Latest price sync of each provider",
          window: `last ${AUDIT_WINDOW_HOURS} hours`,
        }}
        actions={
          <ConfirmButton
            size="sm"
            variant="outline"
            className="h-10"
            icon={<FlaskConical aria-hidden />}
            pending={request.isPending && request.variables === undefined}
            disabled={request.isPending}
            title="Check every provider now?"
            description={CHECK_EFFECT}
            confirmLabel="Check all providers"
            onConfirm={() => request.mutate(undefined)}
          >
            Check all providers
          </ConfirmButton>
        }
      >
        <DataTable
          columns={[
            { key: "provider", label: "Provider" },
            { key: "checked", label: "Last checked" },
            { key: "compared", label: "Compared", align: "right" },
            { key: "match", label: "Match", align: "right" },
            { key: "differ", label: "Differ", align: "right" },
            { key: "not", label: "Not compared", align: "right" },
            { key: "action", label: "", align: "right" },
          ]}
          rows={audit.providers.map((provider) => {
            const row = byId.get(provider.providerId);
            const done = provider.state === "compared";
            return {
              key: provider.providerId,
              cells: {
                provider: providerName(provider.providerId),
                checked: <LastChecked provider={provider} row={row} />,
                compared: done ? formatInt(provider.compared) : "–",
                match: done ? formatInt(provider.match) : "–",
                differ: done ? formatInt(provider.differ) : "–",
                not: formatInt(
                  Math.max(0, (row?.active_tests ?? 0) - provider.compared),
                ),
                action: (
                  <ConfirmButton
                    size="sm"
                    variant="outline"
                    className="h-10"
                    pending={
                      (request.isPending &&
                        request.variables === provider.providerId) ||
                      (row?.queued_jobs ?? 0) > 0
                    }
                    disabled={request.isPending}
                    title={`Check ${providerName(provider.providerId)} now?`}
                    description={CHECK_EFFECT}
                    confirmLabel="Check now"
                    onConfirm={() => request.mutate(provider.providerId)}
                  >
                    {(row?.queued_jobs ?? 0) > 0 ? "Queued" : "Check now"}
                  </ConfirmButton>
                ),
              },
            };
          })}
        />
      </Panel>

      <Differences audit={audit} />
      <Unreadable audit={audit} />
    </>
  );
}

const CHECK_EFFECT =
  "This runs the provider's price sync, because the sync makes the comparison. It also updates live prices and links to match the provider, as the six-hourly schedule does. A Lola Health sync compares a quarter of its lists, so all four quarters take a day. Results appear here within about 15 minutes.";

function LastChecked({
  provider,
  row,
}: {
  provider: ProviderComparison;
  row: PriceSyncStatusRow | undefined;
}) {
  const lastSync = formatDateTimeYear(
    row?.last_cycle?.finished_at ?? row?.last_cycle?.started_at,
  );
  if (provider.state === "compared")
    return (
      <>
        <span className="whitespace-nowrap">
          {formatDateTimeYear(provider.checkedAt)}
        </span>
        {provider.partsMissing > 0 && (
          <p className="text-xs text-muted-foreground">
            {plural(provider.partsMissing, "part")} of its catalogue not
            compared yet
          </p>
        )}
      </>
    );
  return (
    <>
      <StatusPill tone="idle">
        {provider.state === "no_comparison_in_sync"
          ? "Not checked by its sync"
          : "Not compared yet"}
      </StatusPill>
      <p className="mt-1 text-xs text-muted-foreground">Last sync {lastSync}</p>
    </>
  );
}

function Differences({ audit }: { audit: BiomarkerAudit }) {
  const [provider, setProvider] = useState(ALL);
  const counts = new Map<string, number>();
  for (const item of audit.differences)
    counts.set(item.providerId, (counts.get(item.providerId) ?? 0) + 1);
  const shown = audit.differences.filter(
    (item) => provider === ALL || item.providerId === provider,
  );

  return (
    <Panel
      title={`Lists that differ (${formatInt(audit.differences.length)})`}
      subtitle="Read the provider's page before you change anything. Names in bold are spelt differently from, or missing in, the other list."
      actions={
        counts.size > 1 && (
          <label className="flex items-center gap-2 text-xs">
            Provider
            <select
              value={provider}
              onChange={(event) => setProvider(event.target.value)}
              className="h-10 rounded-md border bg-background px-2 text-sm"
            >
              <option value={ALL}>All</option>
              {[...counts].map(([id, n]) => (
                <option key={id} value={id}>
                  {providerName(id)} ({n})
                </option>
              ))}
            </select>
          </label>
        )
      }
    >
      {shown.length === 0 ? (
        <EmptyState title="No differences on record">
          Look at the number of tests compared before you read this as good
          news.
        </EmptyState>
      ) : (
        <ul className="divide-y">
          {shown.map((item) => (
            <Difference key={item.key} item={item} audit={audit} />
          ))}
        </ul>
      )}
      {audit.differencesNotListed > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          {plural(audit.differencesNotListed, "more difference")} counted but
          not listed. Each sync keeps its first 50.
        </p>
      )}
    </Panel>
  );
}

function Difference({
  item,
  audit,
}: {
  item: BiomarkerDifference;
  audit: BiomarkerAudit;
}) {
  const queryClient = useQueryClient();
  const applyList = useServerFn(applyProviderBiomarkerList);
  const apply = useMutation({
    mutationFn: (testId: string) =>
      applyList({ data: { runId: item.runId, testId } }),
    onSuccess: (result) =>
      result.ok ? toast.success(result.message) : toast.error(result.message),
    onError: (error) =>
      toast.error("The change was not confirmed.", {
        description: actionErrorText(error),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: AUDIT_KEY }),
  });

  const current = item.testId ? audit.currentLists.get(item.testId) : undefined;
  const changed =
    current !== undefined &&
    item.stored !== null &&
    !sameNames(current, item.stored);
  const { stored, provider, testId } = item;

  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words text-sm font-medium">{item.testName}</h3>
          <p className="text-xs text-muted-foreground">
            {providerName(item.providerId)}
            {item.url && (
              <>
                {" · "}
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline underline-offset-2"
                >
                  Open the provider's page
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </>
            )}
          </p>
        </div>
        {changed ? (
          <StatusPill tone="ok">Our list changed since this check</StatusPill>
        ) : (
          testId &&
          stored &&
          provider &&
          provider.length > 0 && (
            <ConfirmButton
              size="sm"
              variant="outline"
              className="h-10"
              pending={apply.isPending}
              title={`Use the provider's list for ${item.testName}?`}
              description={
                <>
                  <p>
                    This replaces our {plural(stored.length, "name")} with the
                    provider's {plural(provider.length, "name")} on the live
                    site. The change log keeps the old list.
                  </p>
                  <p>New list: {provider.join(", ")}.</p>
                </>
              }
              confirmLabel="Replace our list"
              onConfirm={() => apply.mutate(testId)}
            >
              Use the provider's list
            </ConfirmButton>
          )
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <NameList
          title="We show"
          names={stored}
          count={item.storedCount}
          other={provider}
        />
        <NameList
          title="The provider's page says"
          names={provider}
          count={item.providerCount}
          other={stored}
        />
      </div>
    </li>
  );
}

function NameList({
  title,
  names,
  count,
  other,
}: {
  title: string;
  names: string[] | null;
  count: number | null;
  other: string[] | null;
}) {
  const marked = names && other ? onlyIn(names, other) : new Set<string>();
  return (
    <div className="min-w-0 rounded-lg border bg-muted/20 p-3 text-sm">
      <p className="text-xs font-medium text-muted-foreground">
        {title}: {count === null ? "no number" : plural(count, "biomarker")}
      </p>
      {names && names.length > 0 ? (
        <p className="mt-1 break-words">
          {names.map((name, index) => (
            <span key={`${index}:${name}`}>
              {index > 0 && ", "}
              {marked.has(name) ? <strong>{name}</strong> : name}
            </span>
          ))}
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">
          {names ? "The list is empty." : "The sync recorded only the number."}
        </p>
      )}
    </div>
  );
}

function Unreadable({ audit }: { audit: BiomarkerAudit }) {
  const total = audit.providers.reduce((n, p) => n + p.unreadable, 0);
  if (total === 0) return null;
  return (
    <Panel
      title={`Tests not compared (${formatInt(total)})`}
      subtitle="Each sync read these tests and could not compare their lists. The reason is beside each one. Any list we show for them has not been checked."
    >
      <DataTable
        columns={[
          { key: "test", label: "Test" },
          { key: "provider", label: "Provider" },
          { key: "reason", label: "Why" },
        ]}
        rows={audit.unreadable.map((test, index) => ({
          key: `${test.providerId}:${test.testId}:${index}`,
          cells: {
            test: test.url ? (
              <a
                href={test.url}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                {test.testName}
              </a>
            ) : (
              test.testName
            ),
            provider: providerName(test.providerId),
            reason: test.reason,
          },
        }))}
      />
      {total > audit.unreadable.length && (
        <p className="mt-3 text-xs text-muted-foreground">
          {plural(total - audit.unreadable.length, "more test")} counted but not
          listed. Each sync keeps its first 50.
        </p>
      )}
    </Panel>
  );
}

/** The four runs of the old audit, kept for the record. */
function ArchivedAudits() {
  const [open, setOpen] = useState(false);
  const archive = useQuery({
    queryKey: ["control", "biomarker-audit-archive"],
    queryFn: fetchArchivedAudit,
    enabled: open,
    staleTime: Infinity,
  });
  return (
    <details
      className="rounded-xl border bg-card px-4 text-sm"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer select-none py-3 font-medium">
        Older audit runs, June to September 2026
      </summary>
      <div className="space-y-3 pb-4">
        <p className="max-w-prose text-xs text-muted-foreground">
          These came from a search for words such as "alt" inside a page's text,
          which also matched "health". Do not rely on them. No result was ever
          applied.
        </p>
        <ReadState query={archive} what="The older runs">
          {(older) => (
            <DataTable
              columns={[
                { key: "date", label: "Date" },
                { key: "test", label: "Test" },
                { key: "provider", label: "Provider" },
                { key: "result", label: "Result" },
                { key: "ours", label: "Ours", align: "right" },
                { key: "found", label: "Found", align: "right" },
              ]}
              rows={older.map((row) => ({
                key: row.id,
                cells: {
                  date: formatDate(row.created_at),
                  test: row.test_name,
                  provider: providerName(row.provider_id),
                  result: row.delta.replace(/-/g, " "),
                  ours: formatInt(row.stored_count),
                  found: formatInt(row.scraped_count),
                },
              }))}
            />
          )}
        </ReadState>
      </div>
    </details>
  );
}
