import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getJunkScrapeLabels } from "@/lib/admin/control-data.functions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { decodeHtmlEntities } from "@/utils/decode-html-entities";
import {
  AUDIT_OLDER_RUNS_AFTER_DAYS,
  auditApplyBlockReason,
  isOlderAuditRun,
  junkLabelSet,
} from "@/lib/admin/biomarker-audit-rules";
import { formatDateTimeYear } from "@/lib/os/format";

type AuditRow = {
  id: string;
  run_id: string;
  provider_id: string;
  provider_test_id: string | null;
  test_name: string;
  url: string | null;
  stored_list: string[] | null;
  stored_count: number | null;
  scraped_biomarkers: string[] | null;
  scraped_count: number | null;
  delta: string;
  notes: string | null;
  approved: boolean;
  created_at: string;
};

const PROVIDERS = [
  "all",
  "goodbody-clinic",
  "medichecks",
  "randox",
  "lola-health",
  "london-medical-laboratory",
  "london-health-company",
  "clinilabs",
  "tuli-health",
];

const DELTA_COLOURS: Record<string, string> = {
  match: "bg-green-100 text-green-800",
  "count-mismatch": "bg-amber-100 text-amber-800",
  "list-mismatch": "bg-orange-100 text-orange-800",
  "extraction-failed": "bg-rose-100 text-rose-800",
  "missing-stored": "bg-blue-100 text-blue-800",
};

export default function AdminBiomarkerAuditPage() {
  const { toast } = useToast();
  const fetchJunkLabels = useServerFn(getJunkScrapeLabels);
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [provider, setProvider] = useState<string>("goodbody-clinic");
  const [filterDelta, setFilterDelta] = useState<string>("all");
  const [showOlder, setShowOlder] = useState(false);
  const [junkLabels, setJunkLabels] = useState<Set<string>>(new Set());
  // Null until the junk list has loaded: Apply stays off until it has.
  const [junkLoaded, setJunkLoaded] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("biomarker_audit_runs" as never)
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) {
      toast({
        title: "Failed to load audit",
        description: error.message,
        variant: "destructive",
      });
    } else {
      setRows((data as unknown as AuditRow[]) ?? []);
    }
    // The junk list is a server-only table, read through an admin check.
    try {
      setJunkLabels(junkLabelSet(await fetchJunkLabels()));
      setJunkLoaded(true);
    } catch {
      setJunkLoaded(false);
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const runAudit = async () => {
    setRunning(true);
    try {
      const { edgeInvoke } = await import("@/lib/edgeInvoke");
      const data = await edgeInvoke<{ audited?: number; mismatches?: number }>(
        "audit-biomarkers",
        {
          provider_id: provider === "all" ? undefined : provider,
          limit: 25,
        },
      );
      toast({
        title: "Audit complete",
        description: `Audited ${data?.audited ?? 0}, ${data?.mismatches ?? 0} mismatches`,
      });
      await load();
    } catch (err) {
      toast({
        title: "Audit failed",
        description: err instanceof Error ? err.message : String(err),
        variant: "destructive",
      });
    } finally {
      setRunning(false);
    }
  };

  const applyCorrection = async (row: AuditRow) => {
    if (!row.scraped_biomarkers || row.scraped_biomarkers.length === 0) return;
    if (!junkLoaded || auditApplyBlockReason(row, junkLabels, Date.now()))
      return;
    const { error } = await supabase
      .from("provider_tests" as never)
      .update({
        biomarkers_list: row.scraped_biomarkers as never,
        biomarker_count: row.scraped_biomarkers.length,
        updated_at: new Date().toISOString(),
      } as never)
      .eq("is_active", true)
      .eq("provider_id", row.provider_id)
      .eq("test_name", row.test_name);
    if (error) {
      toast({
        title: "Update failed",
        description: error.message,
        variant: "destructive",
      });
      return;
    }
    await supabase
      .from("biomarker_audit_runs" as never)
      .update({
        approved: true,
        approved_at: new Date().toISOString(),
      } as never)
      .eq("id", row.id);
    toast({
      title: "Applied",
      description: `${decodeHtmlEntities(row.test_name)} updated`,
    });
    await load();
  };

  const matching = useMemo(() => {
    return rows.filter(
      (r) =>
        (provider === "all" || r.provider_id === provider) &&
        (filterDelta === "all" || r.delta === filterDelta),
    );
  }, [rows, provider, filterDelta]);
  const olderCount = useMemo(
    () =>
      matching.filter((r) => isOlderAuditRun(r.created_at, Date.now())).length,
    [matching],
  );
  const filtered = useMemo(
    () =>
      showOlder
        ? matching
        : matching.filter((r) => !isOlderAuditRun(r.created_at, Date.now())),
    [matching, showOlder],
  );

  return (
    <div className="space-y-6">
      <Card className="p-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold mb-1">Provider</label>
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            className="border rounded px-3 py-2 text-sm"
          >
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Delta</label>
          <select
            value={filterDelta}
            onChange={(e) => setFilterDelta(e.target.value)}
            className="border rounded px-3 py-2 text-sm"
          >
            {[
              "all",
              "match",
              "count-mismatch",
              "list-mismatch",
              "extraction-failed",
              "missing-stored",
            ].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <Button onClick={runAudit} disabled={running}>
          {running ? "Auditing…" : "Run audit (25 tests)"}
        </Button>
        <Button variant="outline" onClick={load} disabled={loading}>
          Refresh
        </Button>
        {olderCount > 0 && (
          <Button
            variant="outline"
            aria-pressed={showOlder}
            onClick={() => setShowOlder((v) => !v)}
          >
            {showOlder ? "Hide older runs" : `Show older runs (${olderCount})`}
          </Button>
        )}
        <span className="text-sm text-muted-foreground ml-auto">
          {filtered.length} rows shown
          {!showOlder && olderCount > 0
            ? `, ${olderCount} older than ${AUDIT_OLDER_RUNS_AFTER_DAYS} days hidden`
            : ""}
        </span>
      </Card>

      <div className="space-y-3">
        {filtered.map((row) => (
          <Card key={row.id} className="p-4">
            <div className="flex items-start justify-between gap-4 flex-wrap mb-3">
              <div>
                <h3 className="font-semibold text-lg">
                  {decodeHtmlEntities(row.test_name)}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {row.provider_id} · {formatDateTimeYear(row.created_at)}
                </p>
                {row.url && (
                  <a
                    href={row.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-blue-600 underline break-all"
                  >
                    {row.url}
                  </a>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Badge className={DELTA_COLOURS[row.delta] ?? "bg-gray-100"}>
                  {row.delta}
                </Badge>
                {row.approved && (
                  <Badge className="bg-green-100 text-green-800">
                    approved
                  </Badge>
                )}
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="font-semibold mb-1">
                  Stored ({row.stored_count ?? 0})
                </p>
                <ul className="list-disc list-inside text-muted-foreground space-y-0.5">
                  {(row.stored_list ?? []).map((b, i) => (
                    <li key={i}>{decodeHtmlEntities(b)}</li>
                  ))}
                  {(!row.stored_list || row.stored_list.length === 0) && (
                    <li>—</li>
                  )}
                </ul>
              </div>
              <div>
                <p className="font-semibold mb-1">
                  Scraped from provider ({row.scraped_count ?? 0})
                </p>
                <ul className="list-disc list-inside text-muted-foreground space-y-0.5">
                  {(row.scraped_biomarkers ?? []).map((b, i) => (
                    <li key={i}>{decodeHtmlEntities(b)}</li>
                  ))}
                  {(!row.scraped_biomarkers ||
                    row.scraped_biomarkers.length === 0) && <li>—</li>}
                </ul>
                {row.notes && (
                  <p className="text-xs text-rose-600 mt-1">{row.notes}</p>
                )}
              </div>
            </div>

            {!row.approved &&
              row.delta !== "match" &&
              row.scraped_biomarkers &&
              row.scraped_biomarkers.length > 0 &&
              (() => {
                const blocked = !junkLoaded
                  ? "Apply is off: the junk label list could not be loaded."
                  : auditApplyBlockReason(row, junkLabels, Date.now());
                return (
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
                    {blocked && (
                      <p className="text-xs text-muted-foreground">{blocked}</p>
                    )}
                    <Button
                      size="sm"
                      disabled={blocked !== null}
                      onClick={() => applyCorrection(row)}
                    >
                      Apply scraped values to provider_tests
                    </Button>
                  </div>
                );
              })()}
          </Card>
        ))}
        {filtered.length === 0 && !loading && (
          <p className="text-muted-foreground text-center py-8">
            No audit rows to show. Run an audit to populate.
          </p>
        )}
      </div>
    </div>
  );
}
