/**
 * Admin: Alert routing (IR-3 follow-up).
 * CRUD over security_alert_recipients, a warning for alert types nobody
 * receives, a test alert per recipient sent through an admin server function,
 * and the outcome of the latest alert emails.
 *
 * A recipient's address is chosen from the allowed addresses the database
 * holds (private.alert_recipient_allowlist). The database refuses any other
 * address and any alert type that is not sent, so the form offers neither.
 */
import { useEffect, useState } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useServerFn } from "@tanstack/react-start";
import {
  alertRecipientsApi,
  ALERT_TYPE_OPTIONS,
  DEFAULT_ALERT_TYPES,
  RETIRED_ALERT_LABEL,
  retiredAlertTypes,
  type AlertRecipient,
  type AllowedAddress,
} from "@/api/supabase/alertRecipients.api";
import { AlertDeliveriesCard } from "@/components/admin/alert-deliveries-card";
import {
  alertTypeLabel,
  isSentAlertType,
  unroutedAlertTypes,
} from "@/lib/admin/alert-types";
import { sendRecipientTestAlert } from "@/lib/admin/alert-test.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, Pencil, Plus, Send, Trash2, TriangleAlert } from "lucide-react";
import { formatDateTimeYear } from "@/lib/os/format";
import { ConfirmButton } from "@/components/control/confirm-button";

const formSchema = z.object({
  email: z.string().trim().email().max(255),
  label: z.string().trim().max(80).optional(),
  alert_types: z.array(z.string()).min(1, "Pick at least one alert type"),
  enabled: z.boolean(),
});
type FormValues = z.infer<typeof formSchema>;

const AdminAlertRoutingPage = () => {
  const [rows, setRows] = useState<AlertRecipient[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<AlertRecipient | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<AlertRecipient | null>(
    null,
  );
  const [testingId, setTestingId] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [allowed, setAllowed] = useState<AllowedAddress[]>([]);
  const [allowedFailed, setAllowedFailed] = useState(false);
  const queryClient = useQueryClient();
  const sendTest = useServerFn(sendRecipientTestAlert);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: "",
      label: "",
      alert_types: [...DEFAULT_ALERT_TYPES],
      enabled: true,
    },
  });

  const load = async () => {
    setLoading(true);
    const [{ data, error }, addresses] = await Promise.all([
      alertRecipientsApi.list(),
      alertRecipientsApi.allowedAddresses(),
    ]);
    if (error) toast.error(error.message ?? "Failed to load recipients");
    setLoadFailed(Boolean(error));
    setRows(data ?? []);
    setAllowedFailed(Boolean(addresses.error));
    setAllowed(addresses.data ?? []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    form.reset({
      email: "",
      label: "",
      alert_types: [...DEFAULT_ALERT_TYPES],
      enabled: true,
    });
    setDialogOpen(true);
  };

  const openEdit = (row: AlertRecipient) => {
    setEditing(row);
    form.reset({
      email: row.email,
      label: row.label ?? "",
      // The database refuses a type that is no longer sent, so it is not kept.
      alert_types: (row.alert_types ?? []).filter(isSentAlertType),
      enabled: row.enabled,
    });
    setDialogOpen(true);
  };

  const onSubmit = async (values: FormValues) => {
    const payload = {
      email: values.email,
      label: values.label ?? null,
      alert_types: values.alert_types,
      enabled: values.enabled,
    };
    const { error } = editing
      ? await alertRecipientsApi.update(editing.id, payload)
      : await alertRecipientsApi.create(payload);
    if (error) {
      toast.error(error.message ?? "Save failed");
      return;
    }
    toast.success(editing ? "Recipient updated" : "Recipient added");
    setDialogOpen(false);
    load();
  };

  const onToggle = async (row: AlertRecipient, enabled: boolean) => {
    const { error } = await alertRecipientsApi.toggle(row.id, enabled);
    if (error) {
      toast.error(error.message ?? "Toggle failed");
      return;
    }
    setRows((prev) =>
      prev.map((r) => (r.id === row.id ? { ...r, enabled } : r)),
    );
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const { error } = await alertRecipientsApi.remove(
      pendingDelete.id,
      pendingDelete.email,
    );
    if (error) {
      toast.error(error.message ?? "Delete failed");
      return;
    }
    toast.success("Recipient removed");
    setPendingDelete(null);
    load();
  };

  const sendTestAlert = async (row: AlertRecipient) => {
    setTestingId(row.id);
    try {
      const result = await sendTest({ data: { recipientId: row.id } });
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    } catch {
      toast.error(
        "The test alert was not sent. Sign in again with two-step sign-in and retry.",
      );
    } finally {
      setTestingId(null);
      await queryClient.invalidateQueries({
        queryKey: ["control", "alert-deliveries"],
      });
    }
  };

  // Stored types that are no longer sent leave the recipient on the next save.
  const retiredInForm = retiredAlertTypes([...(editing?.alert_types ?? [])]);
  // The addresses this form may offer: allowed, and not another recipient's.
  const addressOptions = allowed
    .filter((address) => !address.in_use || address.email === editing?.email)
    .map((address) => address.email);
  const addressHelp = allowedFailed
    ? "The allowed addresses could not be loaded. Reload the page to try again."
    : addressOptions.length === 0
      ? "Each allowed address is a recipient already. Another address needs a database change before it can receive alerts."
      : "An address that is not listed here needs a database change before it can receive alerts.";
  const toggleType = (value: string, checked: boolean) => {
    const cur = form.getValues("alert_types");
    form.setValue(
      "alert_types",
      checked ? [...new Set([...cur, value])] : cur.filter((x) => x !== value),
      { shouldValidate: true },
    );
  };

  const unrouted = loading || loadFailed ? [] : unroutedAlertTypes(rows);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4 mr-1" /> Add recipient
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {editing ? "Edit recipient" : "Add recipient"}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-1">
                <Label htmlFor="email">Email</Label>
                <select
                  id="email"
                  {...form.register("email")}
                  aria-describedby="email-help"
                  disabled={addressOptions.length === 0}
                  className="block h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
                >
                  <option value="">Choose an address</option>
                  {addressOptions.map((address) => (
                    <option key={address} value={address}>
                      {address}
                    </option>
                  ))}
                </select>
                <p id="email-help" className="text-xs text-muted-foreground">
                  {addressHelp}
                </p>
                {form.formState.errors.email && (
                  <p className="text-xs text-destructive">
                    Choose an address from the list.
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="label">Label (optional)</Label>
                <Input
                  id="label"
                  {...form.register("label")}
                  placeholder="On-call rotation"
                />
              </div>
              <div className="space-y-2">
                <Label>Alert types</Label>
                <div className="grid max-h-72 gap-2 overflow-y-auto rounded border p-3">
                  {ALERT_TYPE_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-sm"
                    >
                      <Checkbox
                        className="mt-0.5"
                        checked={form.watch("alert_types").includes(opt.value)}
                        onCheckedChange={(v) =>
                          toggleType(opt.value, v === true)
                        }
                      />
                      <span className="min-w-0">
                        <span className="font-medium">{opt.label}</span>{" "}
                        <span className="font-mono text-xs text-muted-foreground">
                          {opt.value}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {opt.description}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                {retiredInForm.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {retiredInForm.join(", ")}{" "}
                    {retiredInForm.length === 1 ? "is" : "are"}{" "}
                    {RETIRED_ALERT_LABEL}. Saving removes{" "}
                    {retiredInForm.length === 1 ? "it" : "them"} from this
                    recipient.
                  </p>
                )}
                {form.formState.errors.alert_types && (
                  <p className="text-xs text-destructive">
                    {form.formState.errors.alert_types.message}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="enabled"
                  checked={form.watch("enabled")}
                  onCheckedChange={(v) => form.setValue("enabled", v)}
                />
                <Label htmlFor="enabled">Enabled</Label>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={
                    form.formState.isSubmitting || addressOptions.length === 0
                  }
                >
                  {editing ? "Save" : "Add"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <p className="text-sm text-muted-foreground">
        Six alert types are emailed. Every scheduled job, the public site and
        the systems behind it are checked every 10 minutes. You get one email
        when something fails, a reminder a day for three days, then one a week,
        and one email when it works again.
      </p>

      {unrouted.length > 0 && (
        <div
          role="alert"
          className="flex gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <TriangleAlert
            className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-medium">
              No one receives {unrouted.length} of the{" "}
              {ALERT_TYPE_OPTIONS.length} alert types
            </p>
            <p className="text-muted-foreground">
              {unrouted.map(alertTypeLabel).join(", ")}. Tick them for an
              enabled recipient, or nobody is told when they happen.
            </p>
          </div>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-4 w-4" /> Recipients ({rows.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-center py-8 text-muted-foreground">
              Loading…
            </div>
          ) : rows.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              {loadFailed
                ? "The recipients could not be loaded."
                : "No recipients yet. Add one so alerts are delivered."}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-24">Enabled</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Label</TableHead>
                  <TableHead>Alert types</TableHead>
                  <TableHead>Updated</TableHead>
                  <TableHead className="w-56 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Switch
                        checked={r.enabled}
                        onCheckedChange={(v) => onToggle(r, v)}
                      />
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {r.email}
                    </TableCell>
                    <TableCell className="text-sm">{r.label ?? "—"}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1 max-w-md">
                        {(r.alert_types ?? []).map((t) => {
                          const retired = retiredAlertTypes([t]).length > 0;
                          return (
                            <Badge
                              key={t}
                              variant={retired ? "outline" : "secondary"}
                              className="text-[10px] font-mono"
                            >
                              {t}
                              {retired && (
                                <span className="ml-1 font-sans text-muted-foreground">
                                  ({RETIRED_ALERT_LABEL})
                                </span>
                              )}
                            </Badge>
                          );
                        })}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTimeYear(r.updated_at)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <ConfirmButton
                        variant="outline"
                        size="sm"
                        className="mr-1"
                        title={`Send a test alert to ${r.email}?`}
                        description={
                          r.enabled
                            ? "One real email goes to this address now. It says that it is a test."
                            : "Enable this recipient to send a test."
                        }
                        confirmLabel="Send the test email"
                        pending={testingId === r.id}
                        disabled={!r.enabled || testingId !== null}
                        icon={<Send className="mr-1 h-4 w-4" />}
                        onConfirm={() => void sendTestAlert(r)}
                      >
                        {testingId === r.id ? "Sending" : "Send test"}
                      </ConfirmButton>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${r.email}`}
                        onClick={() => openEdit(r)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${r.email}`}
                        onClick={() => setPendingDelete(r)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <AlertDeliveriesCard />

      <AlertDialog
        open={!!pendingDelete}
        onOpenChange={(o) => !o && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove recipient?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete?.email} will stop receiving all security alerts.
              This can be reversed by adding them again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminAlertRoutingPage;
