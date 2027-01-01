import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ConfirmButton } from "@/components/control/confirm-button";
import { ReadState } from "@/components/control/read-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  fetchAffiliatePerformance,
  importAffiliateConversions,
  type PerformanceBucket,
} from "@/api/supabase/affiliate.api";
import {
  parseConversionsCsv,
  type ConversionRow,
} from "@/lib/affiliate/parse-conversions-csv";
import { AFFILIATE_PROVIDERS } from "@/lib/affiliate/affiliate-config";
import { londonDayStart, nextLondonDayStart } from "@/lib/affiliate/london-day";
import {
  defaultPerformanceRange,
  rangeProblem,
} from "@/lib/affiliate/performance-range";
import { errorText } from "@/lib/admin/read-error";
import { placementName, providerName } from "@/lib/os/format";

/** Row problems listed under the import. The rest are counted. */
const LISTED = 20;
const gbp = (n: number): string =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(
    n,
  );
const pct = (n: number | null): string =>
  n === null ? "–" : `${(n * 100).toFixed(1)}%`;

const bucketName = (
  id: string | null | undefined,
  kind: "provider_id" | "placement",
): string =>
  !id ? "–" : kind === "provider_id" ? providerName(id) : placementName(id);

function BucketTable({
  title,
  rows,
  keyName,
}: {
  title: string;
  rows: PerformanceBucket[];
  keyName: "provider_id" | "placement";
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No data for this range.
          </p>
        ) : (
          <table className="w-full min-w-[30rem] border-collapse text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-2 pr-2 font-medium">
                  {keyName === "provider_id" ? "Provider" : "Placement"}
                </th>
                <th className="whitespace-nowrap py-2 pl-6 text-right font-medium">
                  Qualified clicks
                </th>
                <th className="whitespace-nowrap py-2 pl-6 text-right font-medium">
                  Conversions
                </th>
                <th className="whitespace-nowrap py-2 pl-6 text-right font-medium">
                  Rate
                </th>
                <th className="whitespace-nowrap py-2 pl-6 text-right font-medium">
                  Commission
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r[keyName] ?? "none"}
                  className="border-t border-border"
                >
                  <td className="py-2 pr-2">
                    {bucketName(r[keyName], keyName)}
                  </td>
                  <td className="whitespace-nowrap py-2 pl-6 text-right tabular-nums">
                    {r.clicks.toLocaleString("en-GB")}
                  </td>
                  <td className="whitespace-nowrap py-2 pl-6 text-right tabular-nums">
                    {r.conversions.toLocaleString("en-GB")}
                  </td>
                  <td className="whitespace-nowrap py-2 pl-6 text-right tabular-nums">
                    {pct(r.conversion_rate)}
                  </td>
                  <td className="whitespace-nowrap py-2 pl-6 text-right tabular-nums">
                    {gbp(r.commission_gbp)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}

export default function AdminAffiliatePage() {
  const [initial] = useState(() => defaultPerformanceRange());
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const badRange = rangeProblem(from, to);
  const [provider, setProvider] = useState("");
  const [importProvider, setImportProvider] = useState("");
  const [messages, setMessages] = useState<string[]>([]);
  const [rowErrors, setRowErrors] = useState<string[]>([]);
  // Rows read from the chosen file. Nothing is written until the import is
  // confirmed.
  const [ready, setReady] = useState<ConversionRow[]>([]);
  // The chosen file's text, read again when the provider changes: a browser
  // does not report the same file chosen twice.
  const [fileText, setFileText] = useState<string | null>(null);
  const qc = useQueryClient();

  const perf = useQuery({
    queryKey: ["control", "affiliate-performance", from, to, provider],
    enabled: badRange === null,
    queryFn: () =>
      fetchAffiliatePerformance(
        londonDayStart(from),
        nextLondonDayStart(to),
        provider || null,
      ),
  });

  const importer = useMutation({
    mutationFn: importAffiliateConversions,
    onSuccess: (s) => {
      setReady([]);
      setFileText(null);
      const alone = s.reversals_alone ?? [];
      setMessages((m) => [
        `Imported ${s.imported} ${s.imported === 1 ? "row" : "rows"}: ${s.matched} matched to a click, ${s.unmatched} unmatched.`,
        ...(alone.length > 0
          ? [
              `${alone.length} reversed ${alone.length === 1 ? "row has a reference" : "rows have references"} that no imported sale has: ${alone.slice(0, LISTED).join(", ")}${alone.length > LISTED ? ` and ${alone.length - LISTED} more` : ""}. ${alone.length === 1 ? "It took" : "They took"} nothing off a total. A sale imported under another reference still counts.`,
            ]
          : []),
        ...m,
      ]);
      void qc.invalidateQueries({
        queryKey: ["control", "affiliate-performance"],
      });
      // Revenue and the Command centre show the same conversions.
      void qc.invalidateQueries({ queryKey: ["control", "os", "revenue"] });
    },
    onError: (e: unknown) =>
      setMessages([`Nothing was imported. ${errorText(e)}`]),
  });

  const readRows = (text: string, forProvider: string) => {
    const { rows, errors, duplicatesJoined, unreadColumns } =
      parseConversionsCsv(text, forProvider || null);
    setRowErrors(errors);
    const notes: string[] = [];
    if (rows.length === 0 && errors.length === 0)
      notes.push("The file holds no conversion rows.");
    if (duplicatesJoined > 0)
      notes.push(
        `${duplicatesJoined} more ${duplicatesJoined === 1 ? "row was" : "rows were"} for a conversion already in this file. The newest row of each counts, and fills what it leaves out from the older ones.`,
      );
    if (unreadColumns.length > 0)
      notes.push(`Columns not read: ${unreadColumns.join(", ")}.`);
    setMessages(notes);
    setReady(rows);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setReady([]);
    setRowErrors([]);
    setFileText(null);
    try {
      const text = await file.text();
      setFileText(text);
      readRows(text, importProvider);
    } catch {
      setMessages(["The file could not be read. Choose it again."]);
    }
  };

  const onImportProvider = (next: string) => {
    setImportProvider(next);
    if (fileText !== null) readRows(fileText, next);
  };

  const readyFor = `${[...new Set(ready.map((row) => row.provider_id))]
    .map(providerName)
    .join(", ")}. `;
  const shown = badRange ? undefined : perf.data;
  const t = shown?.totals;

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-3">
          <div>
            <Label htmlFor="aff-from">From</Label>
            <Input
              id="aff-from"
              type="date"
              aria-invalid={badRange ? true : undefined}
              aria-describedby={badRange ? "aff-range-problem" : undefined}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="aff-to">To</Label>
            <Input
              id="aff-to"
              type="date"
              aria-invalid={badRange ? true : undefined}
              aria-describedby={badRange ? "aff-range-problem" : undefined}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="aff-provider">Provider</Label>
            <select
              id="aff-provider"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
            >
              <option value="">All providers</option>
              {Object.keys(AFFILIATE_PROVIDERS).map((id) => (
                <option key={id} value={id}>
                  {providerName(id)}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {badRange ? (
        <p
          id="aff-range-problem"
          role="alert"
          className="text-sm text-destructive"
        >
          {badRange}
        </p>
      ) : (
        // The figures below show only once they have been read.
        <ReadState query={perf} what="The affiliate figures" rows={3}>
          {() => null}
        </ReadState>
      )}

      {t && (
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ["Qualified clicks", t.clicks.toLocaleString("en-GB")],
            [
              "Recorded clicks",
              t.recorded_clicks != null
                ? t.recorded_clicks.toLocaleString("en-GB")
                : "Not available",
            ],
            [
              "Automated clicks",
              t.automated_clicks != null
                ? t.automated_clicks.toLocaleString("en-GB")
                : "Not available",
            ],
            ["Conversions", t.conversions.toLocaleString("en-GB")],
            ["Conversion rate", pct(t.conversion_rate)],
            ["Commission", gbp(t.commission_gbp)],
          ].map(([label, value]) => (
            <Card key={label}>
              <CardContent className="pt-6">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="text-2xl font-semibold">{value}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {t && (
        <p className="text-xs text-muted-foreground">
          Conversion rate is the share of the qualified clicks in this range
          that led to a conversion in this range. A conversion from an earlier
          click, an automated click or no known click is in Conversions and not
          in the rate. A conversion with no known click shows as unattributed.
          {shown?.clicks_rule ? <> Clicks rule: {shown.clicks_rule}.</> : null}
        </p>
      )}

      {shown && (
        <div className="grid gap-4 lg:grid-cols-2">
          <BucketTable
            title="By provider"
            rows={shown.by_provider}
            keyName="provider_id"
          />
          <BucketTable
            title="By placement"
            rows={shown.by_placement}
            keyName="placement"
          />
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Import conversions (CSV)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Needs a reference and date column; click ID (subid, clickref),
            status, order value and commission are optional. Write dates as
            DD/MM/YYYY or YYYY-MM-DD, with a time if you have one. A time is
            read as UK time unless it names its zone. A date in any other form
            is refused and the row is listed. Amounts are in pounds, such as
            1,234.50. Re-importing updates existing rows. A row with a negative
            amount is a reversal: it reverses the whole sale that has its
            reference, and never lowers a total by itself.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="aff-import-provider">
                Provider for this file
              </Label>
              <select
                id="aff-import-provider"
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={importProvider}
                disabled={importer.isPending}
                onChange={(e) => onImportProvider(e.target.value)}
              >
                <option value="">Use provider column</option>
                {Object.keys(AFFILIATE_PROVIDERS).map((id) => (
                  <option key={id} value={id}>
                    {providerName(id)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="aff-file">CSV file</Label>
              <Input
                id="aff-file"
                type="file"
                accept=".csv,text/csv"
                disabled={importer.isPending}
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
            </div>
          </div>
          {ready.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <p role="status" className="text-sm">
                {ready.length} {ready.length === 1 ? "row" : "rows"} ready.
                Nothing is saved yet.
              </p>
              <ConfirmButton
                pending={importer.isPending}
                title={`Import ${ready.length} conversion ${ready.length === 1 ? "row" : "rows"}?`}
                description={`${readyFor}This adds the rows to the revenue figures. A row with a network reference we already hold for that provider updates it, and what the row leaves out stays as it is. There is no undo button: to correct a row, import it again.`}
                confirmLabel="Import rows"
                onConfirm={() => importer.mutate(ready)}
              >
                Import rows
              </ConfirmButton>
            </div>
          )}
          {messages.length > 0 && (
            <ul
              role={importer.isError ? "alert" : "status"}
              aria-label="Import result"
              className="list-disc pl-5 text-sm"
            >
              {messages.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          )}
          {rowErrors.length > 0 && (
            <div className="text-sm" role="status">
              <p>
                {rowErrors.length === 1
                  ? "1 problem was found in this file."
                  : `${rowErrors.length.toLocaleString("en-GB")} problems were found in this file.`}
                {rowErrors.length > LISTED &&
                  ` The first ${LISTED} are listed.`}{" "}
                A row that is listed here is not imported.
              </p>
              <ul className="mt-1 list-disc pl-5">
                {rowErrors.slice(0, LISTED).map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
