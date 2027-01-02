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
import { useState } from "react";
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
} from "@/api/supabase/alertRecipients.api";
import { AlertDeliveriesCard } from "@/components/admin/alert-deliveries-card";
import {
  alertTypeLabel,
  isSentAlertType,
  unroutedAlertTypes,
} from "@/lib/admin/alert-types";
import { sendRecipientTestAlert } from "@/lib/admin/alert-test.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BusyButton } from "@/components/control/busy-button";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Pencil, Plus, Send, Trash2, TriangleAlert } from "lucide-react";
import { formatDateTimeYear } from "@/lib/os/format";
import { ConfirmButton } from "@/components/control/confirm-button";
import { ReadState } from "@/components/control/read-state";
import { actionErrorText, errorText } from "@/lib/admin/read-error";

const formSchema = z.object({
  email: z.string().trim().email().max(255),
  label: z.string().trim().max(80).optional(),
  alert_types: z.array(z.string()).min(1, "Pick at least one alert type"),
  enabled: z.boolean(),
});
type FormValues = z.infer<typeof formSchema>;

// Under "control", so an action elsewhere in Crux Control reads them again.
const RECIPIENTS_KEY = ["control", "alert-recipients"] as const;

/** The answer of a data file that returns its error instead of throwing it. */
const answered = async <T,>(
  reply: Promise<{ data: T | null; error: Error | null }>,
): Promise<T | null> => {
  const { data, error } = await reply;
  if (error) throw error;
  return data;
};

/** What turning this recipient off, or removing it, leaves unsent. */
const silenced = (
  row: AlertRecipient,
  all: readonly AlertRecipient[],
): string => {
  const types = unroutedAlertTypes(all.filter((other) => other.id !== row.id));
  if (!row.enabled || types.length === 0) return "";
  return types.length === ALERT_TYPE_OPTIONS.length
    ? " No one else receives alerts, so nobody is told when something fails."
    : ` No one else receives these: ${types.map(alertTypeLabel).join(", ")}.`;
};

const AdminAlertRoutingPage = () => {
  const [editing, setEditing] = useState<AlertRecipient | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const recipients = useQuery({
    queryKey: [...RECIPIENTS_KEY, "list"],
    queryFn: async () => (await answered(alertRecipientsApi.list())) ?? [],
  });
  const addresses = useQuery({
    queryKey: [...RECIPIENTS_KEY, "allowed"],
    queryFn: async () =>
      (await answered(alertRecipientsApi.allowedAddresses())) ?? [],
  });
  const allowed = addresses.data ?? [];
  const load = () =>
    queryClient.invalidateQueries({ queryKey: RECIPIENTS_KEY });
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
      toast.error("The recipient was not saved", {
        description: errorText(error),
      });
      return;
    }
    toast.success(editing ? "Recipient updated" : "Recipient added");
    setDialogOpen(false);
    void load();
  };

  const toggle = useMutation({
    mutationFn: ({ row, enabled }: { row: AlertRecipient; enabled: boolean }) =>
      answered(alertRecipientsApi.toggle(row.id, enabled)),
    onSuccess: (_, { row, enabled }) =>
      toast.success(
        `${row.email} ${enabled ? "receives alerts again" : "no longer receives alerts"}`,
      ),
    onError: (error) =>
      toast.error("The recipient was not changed", {
        description: errorText(error),
      }),
    onSettled: load,
  });
  const remove = useMutation({
    mutationFn: (row: AlertRecipient) =>
      answered(alertRecipientsApi.remove(row.id, row.email)),
    onSuccess: () => toast.success("Recipient removed"),
    onError: (error) =>
      toast.error("The recipient was not removed", {
        description: errorText(error),
      }),
    onSettled: load,
  });

  const sendTestAlert = async (row: AlertRecipient) => {
    setTestingId(row.id);
    try {
      const result = await sendTest({ data: { recipientId: row.id } });
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    } catch (error) {
      toast.error("The test alert was not confirmed", {
        description: actionErrorText(error),
      });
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
  const addressHelp = addresses.isError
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

  // Nothing is said of a list that has not been read.
  const unrouted = recipients.data ? unroutedAlertTypes(recipients.data) : [];

  // What saving the open form would leave unsent that someone receives now.
  const silencedBySaving =
    editing && recipients.data
      ? unroutedAlertTypes([
          ...recipients.data.filter((row) => row.id !== editing.id),
          {
            enabled: form.watch("enabled"),
            alert_types: form.watch("alert_types"),
          },
        ]).filter((type) => !unrouted.includes(type))
      : [];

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
                  aria-invalid={form.formState.errors.email ? true : undefined}
                  aria-describedby={
                    form.formState.errors.email
                      ? "email-help email-error"
                      : "email-help"
                  }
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
                  <p
                    id="email-error"
                    role="alert"
                    className="text-xs text-destructive"
                  >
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
              <div
                role="group"
                aria-labelledby="alert-types-label"
                aria-describedby={
                  form.formState.errors.alert_types
                    ? "alert-types-error"
                    : undefined
                }
                className="space-y-2"
              >
                <p id="alert-types-label" className="text-sm font-medium">
                  Alert types
                </p>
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
                  <p
                    id="alert-types-error"
                    role="alert"
                    className="text-xs text-destructive"
                  >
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
              {silencedBySaving.length > 0 && (
                <p role="status" className="text-sm text-destructive">
                  After this, no one receives{" "}
                  {silencedBySaving.map(alertTypeLabel).join(", ")}.
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                >
                  Cancel
                </Button>
                <BusyButton
                  type="submit"
                  busy={form.formState.isSubmitting}
                  busyText="Saving"
                  disabled={addressOptions.length === 0}
                >
                  {editing ? "Save" : "Add"}
                </BusyButton>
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
            <Bell className="h-4 w-4" /> Recipients
            {recipients.data ? ` (${recipients.data.length})` : ""}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ReadState query={recipients} what="The recipients" rows={3}>
            {(rows) =>
              rows.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  No recipients yet. Add one so alerts are delivered.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-40">Alerts</TableHead>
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
                          <span className="mr-2 text-sm">
                            {r.enabled ? "On" : "Off"}
                          </span>
                          <ConfirmButton
                            size="sm"
                            variant="outline"
                            aria-label={`${r.enabled ? "Turn off" : "Turn on"} alerts to ${r.email}`}
                            title={
                              r.enabled
                                ? `Stop alerts to ${r.email}?`
                                : `Send alerts to ${r.email} again?`
                            }
                            description={
                              r.enabled
                                ? `No alert email goes to this address until you turn it on again.${silenced(r, rows)}`
                                : "This address receives the alert types listed beside it from now on."
                            }
                            confirmLabel={r.enabled ? "Turn off" : "Turn on"}
                            destructive={r.enabled}
                            pending={
                              toggle.isPending &&
                              toggle.variables?.row.id === r.id
                            }
                            onConfirm={() =>
                              toggle.mutate({ row: r, enabled: !r.enabled })
                            }
                          >
                            {r.enabled ? "Turn off" : "Turn on"}
                          </ConfirmButton>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {r.email}
                        </TableCell>
                        <TableCell className="text-sm">
                          {r.label ?? "–"}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1 max-w-md">
                            {(r.alert_types ?? []).map((t) => {
                              const retired = retiredAlertTypes([t]).length > 0;
                              return (
                                <Badge
                                  key={t}
                                  variant={retired ? "outline" : "secondary"}
                                  className="text-[10px]"
                                >
                                  {alertTypeLabel(t)}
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
                            disabled={
                              !r.enabled ||
                              (testingId !== null && testingId !== r.id)
                            }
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
                          <ConfirmButton
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${r.email}`}
                            icon={
                              <Trash2 className="h-4 w-4 text-destructive" />
                            }
                            title={`Remove ${r.email}?`}
                            description={`This address stops receiving every alert. You can add it again.${silenced(r, rows)}`}
                            confirmLabel="Remove"
                            destructive
                            pending={
                              remove.isPending && remove.variables?.id === r.id
                            }
                            onConfirm={() => remove.mutate(r)}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )
            }
          </ReadState>
        </CardContent>
      </Card>

      <AlertDeliveriesCard />
    </div>
  );
};

export default AdminAlertRoutingPage;
