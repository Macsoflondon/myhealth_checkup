import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Loader2,
  MessageSquarePlus,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
  UserPlus,
  Undo2,
} from "lucide-react";
import {
  socIncidentsApi,
  type SocIncident,
  type SocIncidentSeverity,
  type SocIncidentStatus,
  type SocReversibleAction,
} from "@/api/supabase/socIncidents.api";
import { SocIncidentHeatmap } from "@/components/admin/soc-incident-heatmap";
import { playbookForSource } from "@/components/admin/soc-playbooks";
import { ConfirmButton } from "@/components/control/confirm-button";
import { controlKeys } from "@/hooks/os/use-control-figures";
import { errorText } from "@/lib/admin/read-error";

import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { formatDateTimeYear } from "@/lib/os/format";

const STATUS_OPTIONS: Array<SocIncidentStatus | "active" | "all"> = [
  "active",
  "open",
  "acknowledged",
  "resolved",
  "suppressed",
  "all",
];
const SEVERITY_OPTIONS: Array<SocIncidentSeverity | "all"> = [
  "all",
  "critical",
  "high",
  "medium",
  "low",
  "info",
];

const severityClasses: Record<SocIncidentSeverity, string> = {
  critical: "bg-clinical-alert text-clinical-alert-foreground",
  high: "bg-error text-error-foreground",
  medium: "bg-health-warning text-primary-foreground",
  low: "bg-primary-container text-primary-on-container",
  info: "bg-muted text-muted-foreground",
};

const statusClasses: Record<SocIncidentStatus, string> = {
  open: "bg-error/15 text-error",
  acknowledged: "bg-health-warning/15 text-health-warning",
  resolved: "bg-primary-container text-primary-on-container",
  suppressed: "bg-muted text-muted-foreground",
};

export function SocIncidentsPanel() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<
    SocIncidentStatus | "active" | "all"
  >("active");
  const [severityFilter, setSeverityFilter] = useState<
    SocIncidentSeverity | "all"
  >("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [resolveDialog, setResolveDialog] = useState<{
    incident: SocIncident;
    note: string;
  } | null>(null);
  const [reopenDialog, setReopenDialog] = useState<{
    incident: SocIncident;
    reason: string;
  } | null>(null);
  const [noteDialog, setNoteDialog] = useState<{
    incidentId: string;
    note: string;
  } | null>(null);

  const listQuery = useQuery({
    queryKey: ["soc-incidents", statusFilter, severityFilter],
    queryFn: async () => {
      const statuses: SocIncidentStatus[] | undefined =
        statusFilter === "all"
          ? undefined
          : statusFilter === "active"
            ? ["open", "acknowledged"]
            : [statusFilter];
      const response = await socIncidentsApi.list({
        status: statuses,
        severity: severityFilter === "all" ? undefined : [severityFilter],
        limit: 200,
      });
      if (response.error) throw response.error;
      const rows = response.data ?? [];
      return { rows, total: response.count ?? rows.length };
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const eventsQuery = useQuery({
    queryKey: ["soc-incident-events", expandedId],
    queryFn: async () => {
      if (!expandedId) return [];
      const response = await socIncidentsApi.getEvents(expandedId);
      if (response.error) throw response.error;
      return response.data ?? [];
    },
    enabled: !!expandedId,
  });

  // Neither table is in the realtime publication: every action reads the list,
  // the history and the totals again.
  const refresh = () => {
    for (const queryKey of [
      ["soc-incidents"],
      ["soc-incident-events"],
      controlKeys.soc,
      controlKeys.health,
    ])
      void queryClient.invalidateQueries({ queryKey });
  };
  /** Shows the real reason a change was not saved. */
  const failed = (what: string) => (error: unknown) =>
    toast.error(what, { description: errorText(error) });
  const saved = async <T,>(
    change: Promise<{ data: T | null; error: Error | null }>,
  ): Promise<T | null> => {
    const { data, error } = await change;
    if (error) throw error;
    return data;
  };

  const clusterMutation = useMutation({
    mutationFn: () => socIncidentsApi.triggerCluster(),
    onSuccess: (r) =>
      toast.success("Checked for new incidents", {
        description: `${r.signals_scanned} signals read, ${r.incidents_created} new incidents, ${r.incidents_updated} updated, ${r.incidents_auto_resolved ?? 0} closed.`,
      }),
    onError: failed("The check did not finish"),
    onSettled: refresh,
  });
  const ackMutation = useMutation({
    mutationFn: (id: string) => saved(socIncidentsApi.acknowledge(id)),
    onSuccess: () => toast.success("Incident acknowledged"),
    onError: failed("The incident was not acknowledged"),
    onSettled: refresh,
  });
  const assignMutation = useMutation({
    mutationFn: (id: string) => saved(socIncidentsApi.assignToSelf(id)),
    onSuccess: () => toast.success("Assigned to you"),
    onError: failed("The incident was not assigned"),
    onSettled: refresh,
  });
  const unassignMutation = useMutation({
    mutationFn: (id: string) => saved(socIncidentsApi.unassign(id)),
    onSuccess: () => toast.success("No longer assigned"),
    onError: failed("The incident is still assigned"),
    onSettled: refresh,
  });
  const resolveMutation = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) =>
      saved(socIncidentsApi.resolve(id, note)),
    onSuccess: () => {
      toast.success("Incident resolved");
      setResolveDialog(null);
    },
    onError: failed("The incident was not resolved"),
    onSettled: refresh,
  });
  const reopenMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      saved(socIncidentsApi.reopen(id, reason)),
    onSuccess: () => {
      toast.success("Incident reopened");
      setReopenDialog(null);
    },
    onError: failed("The incident was not reopened"),
    onSettled: refresh,
  });
  const noteMutation = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) =>
      saved(socIncidentsApi.addNote(id, note)),
    onSuccess: () => {
      toast.success("Note added");
      setNoteDialog(null);
    },
    onError: failed("The note was not saved"),
    onSettled: refresh,
  });
  const actionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: SocReversibleAction }) =>
      socIncidentsApi.executeAction(id, action),
    onSuccess: (r) =>
      toast.success(
        r.affected === 0
          ? "Nothing matched, so nothing changed"
          : `${r.affected} ${r.affected === 1 ? "alert" : "alerts"} changed`,
      ),
    onError: failed("The action did not run"),
    onSettled: refresh,
  });

  const incidents = listQuery.data?.rows ?? [];
  const total = listQuery.data?.total;

  return (
    <>
      <Card variant="outlined" className="p-4 bg-card/95">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-1 flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-primary" />
              <h2 className="text-lg font-semibold text-foreground">
                Incidents
              </h2>
              <Badge className="bg-primary text-primary-foreground">
                {total === undefined
                  ? "Not known"
                  : `${total} ${statusFilter === "all" ? "in all" : statusFilter}`}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Signals grouped by source and cause. Active means open or
              acknowledged.
              {total !== undefined && total > incidents.length
                ? ` The newest ${incidents.length} of ${total} are listed.`
                : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-40">
              <Label className="text-xs">Status</Label>
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s === "active" ? "Active" : s === "all" ? "All" : s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-40">
              <Label className="text-xs">Severity</Label>
              <Select
                value={severityFilter}
                onValueChange={(v) =>
                  setSeverityFilter(v as SocIncidentSeverity | "all")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SEVERITY_OPTIONS.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <ConfirmButton
              title="Check for new incidents now?"
              description="The clustering job runs once. It can open, update or close incidents, and a new high or critical incident sends an alert email. It also runs by itself every five minutes."
              confirmLabel="Run the check"
              pending={clusterMutation.isPending}
              icon={<RefreshCw className="mr-2 h-4 w-4" />}
              onConfirm={() => clusterMutation.mutate()}
            >
              Check for new incidents
            </ConfirmButton>
          </div>
        </div>

        {listQuery.isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : listQuery.error ? (
          <Alert variant="destructive">
            <AlertDescription>
              {(listQuery.error as Error).message}
            </AlertDescription>
          </Alert>
        ) : incidents.length === 0 ? (
          <div className="rounded-md border border-dashed border-border/60 p-10 text-center text-sm text-muted-foreground">
            {statusFilter === "active" && severityFilter === "all"
              ? "No incident is open."
              : "No incident matches these filters."}
          </div>
        ) : (
          <div className="space-y-4">
            <SocIncidentHeatmap incidents={incidents} />
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Severity</TableHead>
                  <TableHead>Incident</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Signals</TableHead>
                  <TableHead>Last seen</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {incidents.map((inc) => {
                  const isExpanded = expandedId === inc.id;
                  const isActive =
                    inc.status === "open" || inc.status === "acknowledged";
                  return (
                    <Fragment key={inc.id}>
                      <TableRow
                        onClick={() =>
                          setExpandedId(isExpanded ? null : inc.id)
                        }
                        className="cursor-pointer"
                      >
                        <TableCell>
                          <Badge
                            className={cn(
                              "capitalize",
                              severityClasses[
                                inc.severity as SocIncidentSeverity
                              ],
                            )}
                          >
                            {inc.severity}
                          </Badge>
                        </TableCell>
                        <TableCell className="min-w-[280px]">
                          <div className="font-medium text-foreground">
                            {inc.title}
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {inc.entity ?? "–"}
                          </div>
                        </TableCell>
                        <TableCell className="capitalize">
                          {inc.source.replace(/-/g, " ")}
                        </TableCell>
                        <TableCell className="text-right font-mono">
                          {inc.signal_count}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatDateTimeYear(inc.last_seen_at)}
                        </TableCell>
                        <TableCell>
                          <Badge
                            className={cn(
                              "capitalize",
                              statusClasses[inc.status as SocIncidentStatus],
                            )}
                          >
                            {inc.status}
                          </Badge>
                        </TableCell>
                        <TableCell
                          className="text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex flex-wrap justify-end gap-1">
                            {isActive && inc.status === "open" && (
                              <ConfirmButton
                                size="sm"
                                variant="outline"
                                title="Acknowledge this incident?"
                                description="It is marked as seen by you. It stays open until someone resolves it."
                                confirmLabel="Acknowledge"
                                pending={ackMutation.isPending}
                                onConfirm={() => ackMutation.mutate(inc.id)}
                              >
                                Acknowledge
                              </ConfirmButton>
                            )}
                            {isActive && !inc.assignee_id && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => assignMutation.mutate(inc.id)}
                                disabled={assignMutation.isPending}
                              >
                                <UserPlus className="mr-1 h-3 w-3" />
                                Assign to me
                              </Button>
                            )}
                            {isActive && inc.assignee_id && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => unassignMutation.mutate(inc.id)}
                                disabled={unassignMutation.isPending}
                              >
                                Unassign
                              </Button>
                            )}
                            {isActive && (
                              <Button
                                size="sm"
                                onClick={() =>
                                  setResolveDialog({ incident: inc, note: "" })
                                }
                              >
                                <CheckCircle2 className="mr-1 h-3 w-3" />
                                Resolve
                              </Button>
                            )}
                            {inc.status === "resolved" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  setReopenDialog({ incident: inc, reason: "" })
                                }
                              >
                                <Undo2 className="mr-1 h-3 w-3" />
                                Reopen
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label="Add a note"
                              onClick={() =>
                                setNoteDialog({ incidentId: inc.id, note: "" })
                              }
                            >
                              <MessageSquarePlus className="h-3 w-3" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                      {isExpanded && (
                        <TableRow>
                          <TableCell colSpan={7} className="bg-muted/30 py-4">
                            {(() => {
                              const playbook = playbookForSource(inc.source);
                              return (
                                <div className="grid gap-4 lg:grid-cols-3">
                                  <div>
                                    <h4 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                                      Summary
                                    </h4>
                                    <p className="text-sm text-foreground">
                                      {inc.summary ?? "–"}
                                    </p>
                                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                                      <div>
                                        <span className="font-semibold">
                                          First seen:
                                        </span>{" "}
                                        {formatDateTimeYear(inc.first_seen_at)}
                                      </div>
                                      <div>
                                        <span className="font-semibold">
                                          Cluster:
                                        </span>{" "}
                                        <code className="text-xs">
                                          {inc.cluster_key}
                                        </code>
                                      </div>
                                      {inc.acknowledged_at && (
                                        <div>
                                          <span className="font-semibold">
                                            Ack:
                                          </span>{" "}
                                          {formatDateTimeYear(
                                            inc.acknowledged_at,
                                          )}
                                        </div>
                                      )}
                                      {inc.resolved_at && (
                                        <div>
                                          <span className="font-semibold">
                                            Resolved:
                                          </span>{" "}
                                          {formatDateTimeYear(inc.resolved_at)}
                                        </div>
                                      )}
                                      {inc.resolution_note && (
                                        <div className="col-span-2">
                                          <span className="font-semibold">
                                            Note:
                                          </span>{" "}
                                          {inc.resolution_note}
                                        </div>
                                      )}
                                    </div>
                                    {inc.sample_signal_ids?.length > 0 && (
                                      <div className="mt-3">
                                        <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                                          Sample signal IDs
                                        </h4>
                                        <div className="max-h-24 overflow-y-auto rounded bg-background/50 p-2 font-mono text-xs">
                                          {inc.sample_signal_ids
                                            .slice(0, 20)
                                            .join(", ")}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                  <div>
                                    <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-muted-foreground">
                                      <BookOpen className="h-3 w-3" />
                                      {playbook.title}
                                    </h4>
                                    <ol className="list-decimal space-y-1 pl-4 text-xs text-foreground">
                                      {playbook.steps.map((step, idx) => (
                                        <li key={idx}>{step}</li>
                                      ))}
                                    </ol>
                                    {playbook.actions.length > 0 && (
                                      <div className="mt-3 space-y-2">
                                        <h5 className="text-[11px] font-semibold uppercase text-muted-foreground">
                                          Reversible actions
                                        </h5>
                                        {playbook.actions.map((act) => (
                                          <ConfirmButton
                                            key={act.key}
                                            size="sm"
                                            variant="outline"
                                            className="h-auto w-full justify-start whitespace-normal py-2 text-left"
                                            icon={<PlayCircle aria-hidden />}
                                            pending={
                                              actionMutation.isPending &&
                                              actionMutation.variables
                                                ?.action === act.key
                                            }
                                            disabled={actionMutation.isPending}
                                            title={`${act.label}?`}
                                            description={act.description}
                                            confirmLabel={act.label}
                                            destructive={act.destructive}
                                            onConfirm={() =>
                                              actionMutation.mutate({
                                                id: inc.id,
                                                action: act.key,
                                              })
                                            }
                                          >
                                            {act.label}
                                          </ConfirmButton>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                  <div>
                                    <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-muted-foreground">
                                      <ClipboardList className="h-3 w-3" />
                                      Timeline
                                    </h4>
                                    {eventsQuery.isLoading ? (
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : eventsQuery.isError ? (
                                      <p
                                        role="alert"
                                        className="text-sm text-error"
                                      >
                                        The history could not be loaded.{" "}
                                        {errorText(eventsQuery.error)}
                                      </p>
                                    ) : (eventsQuery.data ?? []).length ===
                                      0 ? (
                                      <p className="text-sm text-muted-foreground">
                                        Nothing has been recorded yet.
                                      </p>
                                    ) : (
                                      <ul className="space-y-1 text-xs">
                                        {(eventsQuery.data ?? []).map((ev) => (
                                          <li
                                            key={ev.id}
                                            className="border-l-2 border-primary/30 pl-2"
                                          >
                                            <div className="flex items-center gap-2">
                                              <Badge
                                                variant="outline"
                                                className="capitalize"
                                              >
                                                {ev.event_type.replace(
                                                  /_/g,
                                                  " ",
                                                )}
                                              </Badge>
                                              <span className="text-muted-foreground">
                                                {formatDateTimeYear(
                                                  ev.created_at,
                                                )}
                                              </span>
                                            </div>
                                            {ev.detail &&
                                              Object.keys(ev.detail as object)
                                                .length > 0 && (
                                                <pre className="mt-1 max-h-20 overflow-y-auto text-xs text-muted-foreground">
                                                  {JSON.stringify(
                                                    ev.detail,
                                                    null,
                                                    2,
                                                  )}
                                                </pre>
                                              )}
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                </div>
                              );
                            })()}
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Dialog
        open={!!resolveDialog}
        onOpenChange={(open) => !open && setResolveDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resolve incident</DialogTitle>
            <DialogDescription>
              {resolveDialog?.incident.title}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            placeholder="Resolution note (required, min 3 chars)"
            value={resolveDialog?.note ?? ""}
            onChange={(e) =>
              setResolveDialog((prev) =>
                prev ? { ...prev, note: e.target.value } : null,
              )
            }
            rows={4}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setResolveDialog(null)}>
              Cancel
            </Button>
            <Button
              disabled={
                !resolveDialog ||
                resolveDialog.note.trim().length < 3 ||
                resolveMutation.isPending
              }
              onClick={() =>
                resolveDialog &&
                resolveMutation.mutate({
                  id: resolveDialog.incident.id,
                  note: resolveDialog.note,
                })
              }
            >
              Resolve
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!reopenDialog}
        onOpenChange={(open) => !open && setReopenDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reopen incident</DialogTitle>
            <DialogDescription>
              {reopenDialog?.incident.title}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            placeholder="Reason for reopening"
            value={reopenDialog?.reason ?? ""}
            onChange={(e) =>
              setReopenDialog((prev) =>
                prev ? { ...prev, reason: e.target.value } : null,
              )
            }
            rows={3}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setReopenDialog(null)}>
              Cancel
            </Button>
            <Button
              disabled={!reopenDialog || reopenMutation.isPending}
              onClick={() =>
                reopenDialog &&
                reopenMutation.mutate({
                  id: reopenDialog.incident.id,
                  reason: reopenDialog.reason,
                })
              }
            >
              Reopen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!noteDialog}
        onOpenChange={(open) => !open && setNoteDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add note</DialogTitle>
          </DialogHeader>
          <Textarea
            placeholder="Note (visible to all admins)"
            value={noteDialog?.note ?? ""}
            onChange={(e) =>
              setNoteDialog((prev) =>
                prev ? { ...prev, note: e.target.value } : null,
              )
            }
            rows={4}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setNoteDialog(null)}>
              Cancel
            </Button>
            <Button
              disabled={
                !noteDialog ||
                noteDialog.note.trim().length === 0 ||
                noteMutation.isPending
              }
              onClick={() =>
                noteDialog &&
                noteMutation.mutate({
                  id: noteDialog.incidentId,
                  note: noteDialog.note,
                })
              }
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
