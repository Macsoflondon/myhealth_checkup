import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  acknowledgeScan,
  fetchSecurityScans,
  type Finding,
  type SecurityScan,
} from "@/api/supabase/securityScans.api";
import { ConfirmButton } from "@/components/control/confirm-button";
import { ReadState } from "@/components/control/read-state";
import { describeSecurityScan } from "@/lib/admin/audit-results";
import { errorText } from "@/lib/admin/read-error";
import { edgeInvoke } from "@/lib/edgeInvoke";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Plus,
  Minus,
  Pencil,
  Clock,
} from "lucide-react";
import { AdminRecoveryTokenPanel } from "@/components/admin/AdminRecoveryTokenPanel";
import { formatDateTimeYear } from "@/lib/os/format";

/** The scan runs every 15 minutes: later than this, it has stopped. */
const SCANS_STOPPED_MS = 60 * 60_000;

const LevelBadge = ({ level }: { level: "error" | "warn" }) => (
  <Badge
    variant={level === "error" ? "destructive" : "secondary"}
    className="uppercase text-[10px] tracking-wide"
  >
    {level}
  </Badge>
);

export default function AdminSecurityDiffPage() {
  const queryClient = useQueryClient();
  const scans = useQuery({
    queryKey: ["control", "security-scans"],
    queryFn: fetchSecurityScans,
    refetchInterval: 5 * 60_000,
  });
  // Every figure in Crux Control that counts scans is read again.
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["control"] });
  const scan = useMutation({
    mutationFn: async () =>
      describeSecurityScan(await edgeInvoke("security-scan-snapshot")),
    onSettled: refresh,
  });
  const review = useMutation({
    mutationFn: acknowledgeScan,
    onError: (error) =>
      toast.error("The change was not marked as reviewed", {
        description: errorText(error),
      }),
    onSettled: refresh,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-3">
        {scan.isError ? (
          <p role="alert" className="min-w-0 flex-1 break-words text-sm">
            The scan failed. {errorText(scan.error)}
          </p>
        ) : (
          scan.data && (
            <p role="status" className="min-w-0 flex-1 text-sm">
              {scan.data.message}
            </p>
          )
        )}
        <ConfirmButton
          variant="outline"
          className="h-10"
          icon={<RefreshCw aria-hidden />}
          pending={scan.isPending}
          title="Scan now?"
          description="This reads the database's security findings and stores one more scan. The job does the same every 15 minutes. It changes no setting."
          confirmLabel="Scan now"
          onConfirm={() => scan.mutate()}
        >
          Scan now
        </ConfirmButton>
      </div>

      <ReadState query={scans} what="The security scans" rows={8}>
        {({ latest, toReview, toReviewTotal }) => (
          <Scans
            latest={latest}
            toReview={toReview}
            toReviewTotal={toReviewTotal}
            reviewing={review.isPending ? review.variables : null}
            onReview={(id) => review.mutate(id)}
          />
        )}
      </ReadState>

      <AdminRecoveryTokenPanel />
    </div>
  );
}

function Scans({
  latest: scans,
  toReview,
  toReviewTotal,
  reviewing,
  onReview,
}: {
  latest: SecurityScan[];
  toReview: SecurityScan[];
  toReviewTotal: number;
  reviewing: string | null;
  onReview: (id: string) => void;
}) {
  const latest = scans.at(0);
  // A change nobody has scanned for is not a change reviewed.
  const stopped =
    latest !== undefined &&
    Date.now() - Date.parse(latest.scanned_at) > SCANS_STOPPED_MS;
  // A change stays at the top until someone reviews it, however old it is.
  const waiting = new Set(toReview.map((snap) => snap.id));
  const snapshots = [
    ...toReview,
    ...scans.filter((snap) => !waiting.has(snap.id)),
  ];
  return (
    <div className="space-y-6">
      {/* Summary banner */}
      {latest && (
        <Alert
          className={
            toReviewTotal > 0 || stopped
              ? "border-amber-600/40 bg-amber-50 dark:bg-amber-950/30"
              : "border-green-600/40 bg-green-50 dark:bg-green-950/30"
          }
        >
          {toReviewTotal > 0 || stopped ? (
            <ShieldAlert className="h-5 w-5" />
          ) : (
            <ShieldCheck className="h-5 w-5" />
          )}
          <AlertTitle>
            {toReviewTotal > 0
              ? `${toReviewTotal} ${toReviewTotal === 1 ? "change" : "changes"} to review, newest first`
              : stopped
                ? "The scans have stopped, so a new change would not show here"
                : "Every change has been reviewed"}
          </AlertTitle>
          <AlertDescription>
            Last scan {formatDateTimeYear(latest.scanned_at)}:{" "}
            {latest.error_count} errors, {latest.warn_count} warnings.
            {stopped ? " They should run every 15 minutes." : ""}
            {toReviewTotal > toReview.length
              ? ` The newest ${toReview.length} changes are listed.`
              : ""}
          </AlertDescription>
        </Alert>
      )}

      {/* Snapshot list */}
      <div className="space-y-4">
        {snapshots.map((snap) => (
          <Card
            key={snap.id}
            className={
              snap.has_diff && !snap.acknowledged_at
                ? "border-amber-600/40"
                : ""
            }
          >
            <CardHeader>
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Clock className="h-4 w-4 text-muted-foreground" />
                    {formatDateTimeYear(snap.scanned_at)}
                    {snap.id === latest?.id && (
                      <Badge variant="outline" className="ml-2">
                        Latest
                      </Badge>
                    )}
                  </CardTitle>
                  <CardDescription className="mt-1">
                    {snap.total_findings} finding
                    {snap.total_findings === 1 ? "" : "s"}: {snap.error_count}{" "}
                    error · {snap.warn_count} warn
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  {snap.has_diff ? (
                    <Badge variant="destructive">Changed</Badge>
                  ) : (
                    <Badge variant="secondary">No change</Badge>
                  )}
                  {snap.has_diff && !snap.acknowledged_at && (
                    <ConfirmButton
                      size="sm"
                      variant="outline"
                      pending={reviewing === snap.id}
                      disabled={reviewing !== null && reviewing !== snap.id}
                      title="Mark this change as reviewed?"
                      description="It leaves the list of changes to review, with your account and the time beside it. This cannot be undone here. It changes no setting."
                      confirmLabel="I have reviewed it"
                      onConfirm={() => onReview(snap.id)}
                    >
                      Mark as reviewed
                    </ConfirmButton>
                  )}
                  {snap.acknowledged_at && (
                    <Badge variant="outline">
                      Reviewed {formatDateTimeYear(snap.acknowledged_at)}
                    </Badge>
                  )}
                </div>
              </div>
            </CardHeader>

            {snap.has_diff && (
              <CardContent className="space-y-4">
                {snap.added_findings.length > 0 && (
                  <DiffSection
                    icon={<Plus className="h-4 w-4 text-destructive" />}
                    label={`Added (${snap.added_findings.length})`}
                    rows={snap.added_findings}
                  />
                )}
                {snap.removed_findings.length > 0 && (
                  <DiffSection
                    icon={<Minus className="h-4 w-4 text-primary" />}
                    label={`Resolved (${snap.removed_findings.length})`}
                    rows={snap.removed_findings}
                  />
                )}
                {snap.modified_findings.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold mb-2">
                      <Pencil className="h-4 w-4 text-muted-foreground" />
                      Modified ({snap.modified_findings.length})
                    </div>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Finding</TableHead>
                          <TableHead>Before</TableHead>
                          <TableHead>After</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {snap.modified_findings.map((m) => (
                          <TableRow key={m.key}>
                            <TableCell className="font-mono text-xs">
                              {m.key}
                            </TableCell>
                            <TableCell>
                              <LevelBadge level={m.before.level} />{" "}
                              <span className="text-xs text-muted-foreground">
                                {m.before.title}
                              </span>
                            </TableCell>
                            <TableCell>
                              <LevelBadge level={m.after.level} />{" "}
                              <span className="text-xs">{m.after.title}</span>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            )}

            {!snap.has_diff &&
              snap.findings.length > 0 &&
              snap.id === latest?.id && (
                <CardContent>
                  <details>
                    <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
                      Show current findings ({snap.findings.length})
                    </summary>
                    <div className="mt-3">
                      <DiffSection rows={snap.findings} />
                    </div>
                  </details>
                </CardContent>
              )}
          </Card>
        ))}

        {snapshots.length === 0 && (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              No scan has run on this copy of the database. The scheduled job
              adds one every 15 minutes.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function DiffSection({
  icon,
  label,
  rows,
}: {
  icon?: ReactNode;
  label?: string;
  rows: Finding[];
}) {
  return (
    <div>
      {label && (
        <div className="flex items-center gap-2 text-sm font-semibold mb-2">
          {icon}
          {label}
        </div>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-20">Level</TableHead>
            <TableHead className="w-32">Category</TableHead>
            <TableHead>Finding</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((f) => (
            <TableRow key={f.key}>
              <TableCell>
                <LevelBadge level={f.level} />
              </TableCell>
              <TableCell className="text-xs">{f.category}</TableCell>
              <TableCell>
                <div className="font-medium">{f.title}</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {f.detail}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
