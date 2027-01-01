import { COMPLAINT_TIMES } from "../../../../supabase/functions/_shared/complaint-times";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RefreshCw, Trash2 } from "lucide-react";
import {
  COMPLAINTS_LISTED,
  COMPLAINTS_LISTED_MOST,
  ERASE_REASON_LENGTH,
  eraseComplaint,
  fetchComplaints,
  type Complaint,
} from "@/api/supabase/complaints.api";
import { StatusPill } from "@/components/os/ui";
import { BusyButton } from "@/components/control/busy-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText } from "@/lib/admin/read-error";
import { formatDateTimeYear, formatInt } from "@/lib/os/format";
import { ConfirmButton } from "../confirm-button";
import { ReadState } from "../read-state";
import { SectionShell, StatCard } from "../SectionShell";
import { ErasePersonPanel } from "./ErasePersonPanel";

/** The form's categories in plain words. An unknown one shows as stored. */
const CATEGORY_LABELS: Record<string, string> = {
  complaint: "Complaint",
  feedback: "Feedback",
  data_protection: "Data protection request",
  ranking_dispute: "Ranking dispute",
  accessibility: "Accessibility",
  other: "Other",
};

/**
 * A reply to the person, with the reference in its subject. The address is
 * what they typed, so each half is encoded: a "?" or "&" in it must not add
 * a recipient or text to the admin's email.
 */
function replyLink(complaint: Complaint): string {
  const at = complaint.email.lastIndexOf("@");
  const address =
    at < 0
      ? encodeURIComponent(complaint.email)
      : `${encodeURIComponent(complaint.email.slice(0, at))}@${encodeURIComponent(
          complaint.email.slice(at + 1),
        )}`;
  return `mailto:${address}?subject=${encodeURIComponent(
    `Your message to YourHealth Checkup (reference ${complaint.reference})`,
  )}`;
}

/** Erases this one complaint, with the reason the change log keeps. */
function EraseComplaint({ complaint }: { complaint: Complaint }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const id = useId();
  const erase = useMutation({
    mutationFn: () => eraseComplaint(complaint.id, reason.trim()),
    // The list and its totals are counted again, and so is the change log.
    onSuccess: () => {
      toast.success("Complaint erased", {
        description: "The change log keeps your reason.",
      });
      return queryClient.invalidateQueries({ queryKey: ["control"] });
    },
  });
  return (
    <details className="mt-3 border-t pt-2">
      <summary className="min-h-11 cursor-pointer py-3 text-xs text-muted-foreground">
        Erase this complaint
      </summary>
      <div className="space-y-2">
        <label htmlFor={id} className="block text-xs font-medium">
          Reason, at least {ERASE_REASON_LENGTH} characters
        </label>
        <div className="flex flex-wrap gap-2">
          <Input
            id={id}
            value={reason}
            maxLength={500}
            aria-describedby={`${id}-help`}
            onChange={(e) => setReason(e.target.value)}
            className="h-10 min-w-0 flex-1 basis-60"
          />
          <ConfirmButton
            size="sm"
            variant="outline"
            className="h-10"
            destructive
            icon={<Trash2 aria-hidden />}
            pending={erase.isPending}
            disabled={reason.trim().length < ERASE_REASON_LENGTH}
            title={`Erase complaint ${complaint.reference}?`}
            description="This deletes the complaint for good. It cannot be undone."
            confirmLabel="Erase"
            onConfirm={() => erase.mutate()}
          >
            Erase
          </ConfirmButton>
        </div>
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          The change log keeps your reason. Leave out the person&apos;s name,
          email address and reference. The email in the support mailbox is a
          separate copy: delete it there too.
        </p>
        {erase.isError && (
          <p role="alert" className="break-words text-sm text-rose-700">
            Not erased. {errorText(erase.error)}
          </p>
        )}
      </div>
    </details>
  );
}

function ComplaintCard({ complaint }: { complaint: Complaint }) {
  const untold =
    complaint.notified_at === null && complaint.first_seen_at === null;
  return (
    <li className="min-w-0 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span>
              {CATEGORY_LABELS[complaint.category] ?? complaint.category}
            </span>
            <span className="font-mono text-xs font-normal text-muted-foreground">
              {complaint.reference}
            </span>
            {untold && <StatusPill tone="warn">New</StatusPill>}
          </p>
          <p className="mt-1 break-words text-sm" data-no-translate="true">
            {complaint.name}
            {" · "}
            <a className="underline" href={replyLink(complaint)}>
              {complaint.email}
            </a>
          </p>
        </div>
        <time
          dateTime={complaint.created_at}
          className="whitespace-nowrap text-xs text-muted-foreground"
        >
          Received {formatDateTimeYear(complaint.created_at)}
        </time>
      </div>

      {(complaint.provider_name || complaint.order_ref) && (
        <p
          className="mt-2 break-words text-xs text-muted-foreground"
          data-no-translate="true"
        >
          {complaint.provider_name && `Provider: ${complaint.provider_name}`}
          {complaint.provider_name && complaint.order_ref && " · "}
          {complaint.order_ref && `Order reference: ${complaint.order_ref}`}
        </p>
      )}

      <p
        className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 text-sm"
        data-no-translate="true"
      >
        {complaint.message}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {complaint.notified_at ? (
          <StatusPill tone="ok">
            Emailed to support {formatDateTimeYear(complaint.notified_at)}
          </StatusPill>
        ) : (
          <StatusPill tone="error">Not emailed to support</StatusPill>
        )}
        {complaint.acknowledged_at ? (
          <StatusPill tone="ok">
            Acknowledged by email{" "}
            {formatDateTimeYear(complaint.acknowledged_at)}
          </StatusPill>
        ) : (
          <StatusPill tone="warn">
            No acknowledgement sent: reply by hand
          </StatusPill>
        )}
      </div>
      <EraseComplaint complaint={complaint} />
    </li>
  );
}

export default function ComplaintsSection() {
  const [limit, setLimit] = useState(COMPLAINTS_LISTED);
  const complaints = useQuery({
    queryKey: ["control", "complaints", limit],
    queryFn: () => fetchComplaints(limit),
  });

  return (
    <SectionShell
      title="Complaints"
      actions={
        <BusyButton
          variant="outline"
          size="sm"
          busy={complaints.isFetching}
          onClick={() => void complaints.refetch()}
        >
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
          Refresh
        </BusyButton>
      }
    >
      <ReadState query={complaints} what="The complaints" rows={6}>
        {(list) => (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard
                label="Complaints and feedback kept"
                value={formatInt(list.total)}
                hint="Deleted 24 months after receipt"
              />
              <StatCard
                label="New since an admin last looked"
                value={formatInt(list.untold)}
                tone={list.untold > 0 ? "warn" : "good"}
                hint="Not emailed to support and not seen here before"
              />
              <StatCard
                label="Not emailed to support"
                value={formatInt(list.not_notified)}
                tone={list.not_notified > 0 ? "bad" : "good"}
                hint="The email service did not accept the email"
              />
              <StatCard
                label="No acknowledgement sent"
                value={formatInt(list.not_acknowledged)}
                tone={list.not_acknowledged > 0 ? "warn" : "good"}
                hint={`Acknowledge these by hand within ${COMPLAINT_TIMES.acknowledge}`}
              />
            </div>

            <p className="text-sm text-muted-foreground">
              {list.total > list.rows.length
                ? `${formatInt(list.rows.length)} of ${formatInt(list.total)} kept are listed.`
                : `${formatInt(list.total)} kept.`}{" "}
              Those nobody had been told about come first, then the newest. All
              times are UK time. The change log records each time this list is
              read. A message can hold health details: do not copy it anywhere
              but your reply.
            </p>

            {list.rows.length === 0 ? (
              <p className="rounded-lg border border-dashed bg-muted/30 p-5 text-center text-sm text-muted-foreground">
                Nothing has come through the complaints form since it began to
                keep messages.
              </p>
            ) : (
              <ul className="space-y-3">
                {list.rows.map((complaint) => (
                  <ComplaintCard key={complaint.id} complaint={complaint} />
                ))}
              </ul>
            )}
            {list.total > list.rows.length &&
              (limit < COMPLAINTS_LISTED_MOST ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setLimit(COMPLAINTS_LISTED_MOST)}
                >
                  List up to {formatInt(COMPLAINTS_LISTED_MOST)}
                </Button>
              ) : (
                <p className="text-xs text-muted-foreground">
                  This screen lists {formatInt(COMPLAINTS_LISTED_MOST)} at most.
                  The older ones are kept until they are 24 months old but are
                  not shown here.
                </p>
              ))}
          </div>
        )}
      </ReadState>
      <ErasePersonPanel />
    </SectionShell>
  );
}
