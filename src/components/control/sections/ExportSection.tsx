import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download } from "lucide-react";
import { SectionShell } from "../SectionShell";
import { Button } from "@/components/ui/button";
import { adminExport } from "@/lib/admin/control-data.functions";
import {
  EXPORT_DATASETS,
  EXPORT_DATASET_IDS,
  EXPORT_ROW_CAP,
  type ExportDatasetId,
} from "@/lib/admin/control-data";
import { toCsv } from "@/lib/admin/csv";

type Format = "csv" | "json";

function save(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function ExportSection() {
  const fetchExport = useServerFn(adminExport);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const download = async (dataset: ExportDatasetId, format: Format) => {
    setBusy(`${dataset}:${format}`);
    setMessage(null);
    setFailed(false);
    try {
      const { json, capped } = await fetchExport({ data: { dataset } });
      const rows = JSON.parse(json) as Record<string, unknown>[];
      const columns = EXPORT_DATASETS[dataset].columns;
      const stamp = new Date().toISOString().slice(0, 10);
      if (format === "csv")
        save(
          `${dataset}-${stamp}.csv`,
          toCsv(rows, columns),
          "text/csv;charset=utf-8",
        );
      else
        save(
          `${dataset}-${stamp}.json`,
          JSON.stringify(rows, null, 2),
          "application/json",
        );
      setMessage(
        `${EXPORT_DATASETS[dataset].label}: ${rows.length.toLocaleString("en-GB")} rows downloaded${
          capped
            ? `. Only the first ${EXPORT_ROW_CAP.toLocaleString("en-GB")} rows were read.`
            : "."
        }`,
      );
    } catch {
      setFailed(true);
      setMessage(
        "The export could not be made. Check you are signed in with two-step sign-in and try again.",
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <SectionShell title="Export centre">
      <p className="mb-4 text-sm text-muted-foreground">
        Catalogue and alert data only. No export holds an address, user agent,
        user id, email or phone number.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {EXPORT_DATASET_IDS.map((dataset) => (
          <div
            key={dataset}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-card p-4"
          >
            <div className="min-w-0">
              <div className="text-sm font-medium">
                {EXPORT_DATASETS[dataset].label}
              </div>
              <div className="text-xs text-muted-foreground">
                {EXPORT_DATASETS[dataset].description}
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              {(["csv", "json"] as const).map((format) => (
                <Button
                  key={format}
                  size="sm"
                  variant="outline"
                  onClick={() => void download(dataset, format)}
                  disabled={busy !== null}
                  aria-label={`Download ${EXPORT_DATASETS[dataset].label} as ${format.toUpperCase()}`}
                >
                  <Download className="mr-1 h-3.5 w-3.5" />
                  {busy === `${dataset}:${format}` ? "…" : format.toUpperCase()}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {message && (
        <p
          role={failed ? "alert" : "status"}
          className={`mt-4 text-sm ${failed ? "text-destructive" : "text-muted-foreground"}`}
        >
          {message}
        </p>
      )}
    </SectionShell>
  );
}
