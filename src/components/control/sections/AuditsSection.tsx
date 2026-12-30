import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Play } from "lucide-react";
import { fetchBiomarkerAudit } from "@/api/supabase/biomarkerAudit.api";
import { NormalizeCategoriesCard } from "@/components/admin/NormalizeCategoriesCard";
import { StatusPill } from "@/components/os/ui";
import { Button } from "@/components/ui/button";
import { useSocSummary } from "@/hooks/os/use-control-figures";
import { usePriceSyncStatus } from "@/hooks/os/use-price-sync";
import { useImageCheck } from "@/hooks/os/use-run-log";
import {
  describeImageRun,
  describeIndexNow,
  describeLeakedPasswords,
  describeSecurityScan,
  describeSitemap,
  type TaskResult,
} from "@/lib/admin/audit-results";
import { errorText } from "@/lib/admin/read-error";
import { edgeInvoke, EdgeFunctionError } from "@/lib/edgeInvoke";
import {
  formatDate,
  formatDateTime,
  formatInt,
  formatTime,
} from "@/lib/os/format";
import { Link } from "@/lib/router-compat";
import { ConfirmButton } from "../confirm-button";
import { ImageCheckPanel } from "../image-check-panel";
import { SectionShell, StatCard } from "../SectionShell";

interface AuditTask {
  id: string;
  label: string;
  description: string;
  button: string;
  /** What pressing it does, for the confirm. */
  effect: string;
  run: () => Promise<TaskResult>;
  detailsTo?: string;
}

const TASKS: AuditTask[] = [
  {
    id: "verify-images",
    label: "Test pictures",
    description:
      "Opens the stored picture of every listed test. Runs every Monday.",
    button: "Check pictures",
    effect:
      "This opens the stored picture of every listed test on the providers' sites and stores the result below. It takes about half a minute and changes no test.",
    run: async () =>
      describeImageRun(await edgeInvoke("verify-provider-images")),
  },
  {
    id: "security-snapshot",
    label: "Security findings",
    description:
      "Reads the database's security findings and compares them with the last scan. Runs every 15 minutes.",
    button: "Scan now",
    effect: "This stores one more scan. It changes no setting.",
    run: async () =>
      describeSecurityScan(await edgeInvoke("security-scan-snapshot")),
    detailsTo: "/control/security-diff",
  },
  {
    id: "leaked-passwords",
    label: "Leaked password protection",
    description:
      "Tests whether a new account can use a password from a known leak.",
    button: "Test it",
    effect:
      "This tries to create a test account with a leaked password, then deletes the account. No email is sent.",
    run: async () =>
      describeLeakedPasswords(
        await edgeInvoke("check-leaked-password-protection"),
      ),
  },
  {
    id: "indexnow",
    label: "Tell search engines about every page (IndexNow)",
    description: "Sends the address of every page in the sitemap to IndexNow.",
    button: "Send addresses",
    effect:
      "This sends every address in the live sitemap to Bing and the other IndexNow search engines, and asks them to read the pages again. Sending often can get us refused for a day.",
    // No urls: the function reads the live sitemap. A refusal answers with an
    // error status and the count it did take.
    run: () =>
      edgeInvoke("indexnow-submit", {}).then(describeIndexNow, (error) => {
        if (error instanceof EdgeFunctionError && error.body !== undefined) {
          const result = describeIndexNow(error.body);
          if (result.tone === "error") return result;
        }
        throw error;
      }),
  },
  {
    id: "gsc-sitemap",
    label: "Send the sitemap to Google Search Console",
    description:
      "Asks Google to read the sitemap again and shows what Google says about it. Runs every day.",
    button: "Send sitemap",
    effect:
      "This asks Google to read https://myhealthcheckup.co.uk/sitemap.xml again.",
    run: async () => describeSitemap(await edgeInvoke("gsc-resubmit-sitemap")),
    detailsTo: "/control/traffic",
  },
];

export default function AuditsSection() {
  return (
    <SectionShell title="Audit centre">
      <div className="space-y-6">
        <Totals />
        <ul className="divide-y rounded-xl border bg-card">
          {TASKS.map((task) => (
            <TaskRow key={task.id} task={task} />
          ))}
        </ul>
        <ImageCheckPanel />
        <NormalizeCategoriesCard />
      </div>
    </SectionShell>
  );
}

function TaskRow({ task }: { task: AuditTask }) {
  const queryClient = useQueryClient();
  const run = useMutation({
    mutationFn: task.run,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["control"] }),
  });
  const at =
    run.submittedAt > 0
      ? formatTime(new Date(run.submittedAt).toISOString())
      : "";
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <h2 className="text-sm font-medium">{task.label}</h2>
        <p className="text-xs text-muted-foreground">{task.description}</p>
        {run.isPending ? (
          <p role="status" className="text-sm">
            Running since {at}.
          </p>
        ) : run.isError ? (
          <p role="alert" className="break-words text-sm">
            <StatusPill tone="error">Failed at {at}</StatusPill>{" "}
            {errorText(run.error)}
          </p>
        ) : run.data ? (
          <p role="status" className="break-words text-sm">
            <StatusPill tone={run.data.tone}>Run at {at}</StatusPill>{" "}
            {run.data.message}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {task.detailsTo && (
          <Button asChild variant="ghost" size="sm" className="h-10">
            <Link to={task.detailsTo}>
              <ExternalLink aria-hidden /> Details
            </Link>
          </Button>
        )}
        <ConfirmButton
          size="sm"
          variant="outline"
          className="h-10"
          icon={<Play aria-hidden />}
          pending={run.isPending}
          title={`${task.button}?`}
          description={task.effect}
          confirmLabel={task.button}
          onConfirm={() => run.mutate()}
        >
          {task.button}
        </ConfirmButton>
      </div>
    </li>
  );
}

/** Each card reads its own source, so one failed read shows on its own card. */
function Totals() {
  const sync = usePriceSyncStatus();
  const providerIds = sync.data?.map((row) => row.provider_id) ?? [];
  const biomarkers = useQuery({
    queryKey: ["control", "biomarker-audit", providerIds],
    queryFn: () => fetchBiomarkerAudit(providerIds),
    enabled: providerIds.length > 0,
  });
  const pictures = useImageCheck();
  const soc = useSocSummary(7);

  const compared =
    biomarkers.data?.providers.reduce((sum, p) => sum + p.compared, 0) ?? null;
  const match =
    biomarkers.data?.providers.reduce((sum, p) => sum + p.match, 0) ?? 0;
  const pictureTotal =
    pictures.data?.providers.reduce((sum, p) => sum + p.total, 0) ?? 0;
  const pictureFine =
    pictures.data?.providers.reduce((sum, p) => sum + p.ok, 0) ?? 0;
  const scan = soc.data?.latest_scan;
  const changes = soc.data?.security_scans.unreviewed_changes;
  const note = (query: { isError: boolean }, text: string) =>
    query.isError ? "Could not be read" : text;

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <StatCard
        label="Biomarker lists that match"
        value={compared ? `${formatInt(match)} of ${formatInt(compared)}` : "–"}
        hint={note(
          sync.isError ? sync : biomarkers,
          compared === null
            ? "Loading"
            : compared === 0
              ? "Not compared yet: the next price sync does it"
              : "Compared by the latest price syncs",
        )}
      />
      <StatCard
        label="Stored pictures that are fine"
        value={
          pictureTotal > 0
            ? `${formatInt(pictureFine)} of ${formatInt(pictureTotal)}`
            : "–"
        }
        hint={note(
          pictures,
          pictures.data
            ? pictures.data.checkedAt
              ? `Checked ${formatDate(pictures.data.checkedAt)}`
              : "Never checked"
            : "Loading",
        )}
      />
      <StatCard
        label="Security findings"
        value={scan ? formatInt(scan.total) : "–"}
        tone={
          !scan
            ? "default"
            : scan.errors > 0
              ? "bad"
              : scan.total > 0
                ? "warn"
                : "good"
        }
        hint={note(
          soc,
          scan
            ? `${scan.errors} errors, ${scan.warnings} warnings. Scanned ${formatDateTime(scan.scanned_at)}`
            : soc.data
              ? "Never scanned"
              : "Loading",
        )}
      />
      <StatCard
        label="Changes not reviewed"
        value={changes === undefined ? "–" : formatInt(changes)}
        tone={changes === undefined ? "default" : changes > 0 ? "warn" : "good"}
        hint={note(soc, "Security findings, of any age")}
      />
    </div>
  );
}
