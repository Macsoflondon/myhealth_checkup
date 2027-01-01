import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download } from "lucide-react";
import { SectionShell } from "../SectionShell";
import { BusyButton } from "@/components/control/busy-button";
import { adminExport } from "@/lib/admin/control-data.functions";
import {
  EXPORT_DATASETS,
  EXPORT_DATASET_IDS,
  EXPORT_ROW_CAP,
  type ExportDatasetId,
} from "@/lib/admin/control-data";
import { actionErrorText } from "@/lib/admin/read-error";
import { downloadCsv, downloadJson, namedColumns, toCsv } from "@/lib/os/csv";
import { londonToday } from "@/lib/os/range";

type Format = "csv" | "json";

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
      const name = `${dataset}-${londonToday()}`;
      if (format === "csv")
        downloadCsv(name, toCsv(rows, namedColumns(columns)));
      else downloadJson(name, rows);
      setMessage(
        `${EXPORT_DATASETS[dataset].label}: ${rows.length.toLocaleString("en-GB")} rows downloaded${
          capped
            ? `. Only the first ${EXPORT_ROW_CAP.toLocaleString("en-GB")} rows were read.`
            : "."
        }`,
      );
    } catch (error) {
      setFailed(true);
      setMessage(`The export could not be made. ${actionErrorText(error)}`);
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
                <BusyButton
                  key={format}
                  size="sm"
                  variant="outline"
                  onClick={() => void download(dataset, format)}
                  busy={busy === `${dataset}:${format}`}
                  busyText="Reading the rows"
                  disabled={busy !== null}
                  aria-label={`Download ${EXPORT_DATASETS[dataset].label} as ${format.toUpperCase()}`}
                >
                  <Download className="mr-1 h-3.5 w-3.5" />
                  {busy === `${dataset}:${format}`
                    ? "Reading"
                    : format.toUpperCase()}
                </BusyButton>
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
