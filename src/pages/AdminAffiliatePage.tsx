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
import { placementName, providerName } from "@/lib/os/format";

const isoDay = (d: Date): string => d.toISOString().slice(0, 10);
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
  const today = new Date();
  const [from, setFrom] = useState(
    isoDay(new Date(today.getTime() - 30 * 86_400_000)),
  );
  const [to, setTo] = useState(isoDay(today));
  const [provider, setProvider] = useState("");
  const [importProvider, setImportProvider] = useState("");
  const [messages, setMessages] = useState<string[]>([]);
  // Rows read from the chosen file. Nothing is written until the import is
  // confirmed.
  const [ready, setReady] = useState<ConversionRow[]>([]);
  const qc = useQueryClient();

  const perf = useQuery({
    queryKey: ["affiliate-performance", from, to, provider],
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
      setMessages((m) => [
        `Imported ${s.imported} rows: ${s.matched} matched to a click, ${s.unmatched} unmatched.`,
        ...m,
      ]);
      void qc.invalidateQueries({ queryKey: ["affiliate-performance"] });
    },
    onError: (e: unknown) =>
      setMessages([e instanceof Error ? e.message : "Import failed."]),
  });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setReady([]);
    const { rows, errors, duplicatesDropped } = parseConversionsCsv(
      await file.text(),
      importProvider || null,
    );
    setMessages(
      duplicatesDropped > 0
        ? [
            `Dropped ${duplicatesDropped} duplicate rows (kept the last of each).`,
            ...errors,
          ]
        : errors,
    );
    setReady(rows);
    if (rows.length === 0 && errors.length === 0)
      setMessages(["The file holds no conversion rows."]);
  };

  const t = perf.data?.totals;

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-3">
          <div>
            <Label htmlFor="aff-from">From</Label>
            <Input
              id="aff-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="aff-to">To</Label>
            <Input
              id="aff-to"
              type="date"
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

      {/* The figures below show only once they have been read. */}
      <ReadState query={perf} what="The affiliate figures" rows={3}>
        {() => null}
      </ReadState>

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
          Conversion rate is the share of qualified clicks that led to a matched
          conversion. Conversions without a matched click are counted separately
          as unattributed.
          {perf.data?.clicks_rule ? (
            <> Clicks rule: {perf.data.clicks_rule}.</>
          ) : null}
        </p>
      )}

      {perf.data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <BucketTable
            title="By provider"
            rows={perf.data.by_provider}
            keyName="provider_id"
          />
          <BucketTable
            title="By placement"
            rows={perf.data.by_placement}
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
            is refused and the row is listed. Re-importing updates existing
            rows.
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
                onChange={(e) => setImportProvider(e.target.value)}
              >
                <option value="">Use provider column</option>
                {Object.keys(AFFILIATE_PROVIDERS).map((id) => (
                  <option key={id} value={id}>
                    {id}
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
                description="This adds the rows to the revenue figures. A row with a network reference we already hold for that provider replaces it. There is no undo button: to correct a row, import it again."
                confirmLabel="Import rows"
                onConfirm={() => importer.mutate(ready)}
              >
                Import rows
              </ConfirmButton>
            </div>
          )}
          {messages.length > 0 && (
            <ul className="list-disc pl-5 text-sm">
              {messages.slice(0, 20).map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
