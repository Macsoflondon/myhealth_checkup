import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fetchSharingGrants,
  GRANT_STATUSES,
} from "@/api/supabase/dataSharing.api";
import { ReadState } from "@/components/control/read-state";
import { DataTable } from "@/components/os/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate, formatDateTimeYear, formatInt } from "@/lib/os/format";

export default function AdminDataSharingPage() {
  const [status, setStatus] = useState<string>("all");
  const grants = useQuery({
    queryKey: ["control", "sharing-grants"],
    queryFn: fetchSharingGrants,
  });

  return (
    <ReadState query={grants} what="The sharing grants" rows={6}>
      {({ total, rows }) => {
        const count = (value: string) =>
          rows.filter((row) => row.status === value).length;
        const listed =
          status === "all" ? rows : rows.filter((row) => row.status === status);
        return (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {total > rows.length
                ? `The newest ${formatInt(rows.length)} of ${formatInt(total)} grants are listed and counted.`
                : `${formatInt(total)} grants in all, since records began.`}
            </p>
            <div className="flex flex-wrap gap-2">
              {["all", ...GRANT_STATUSES].map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant={status === value ? "default" : "outline"}
                  aria-pressed={status === value}
                  className="capitalize"
                  onClick={() => setStatus(value)}
                >
                  {value} ({value === "all" ? rows.length : count(value)})
                </Button>
              ))}
            </div>
            <div className="rounded-xl border bg-card p-4">
              <DataTable
                emptyText={
                  rows.length === 0
                    ? "Nobody has shared a record yet."
                    : "No grant has this status."
                }
                columns={[
                  { key: "granted", label: "Granted" },
                  { key: "person", label: "Person (id)" },
                  { key: "recipient", label: "Recipient" },
                  { key: "purpose", label: "Purpose" },
                  { key: "status", label: "Status" },
                  { key: "opened", label: "Opened", align: "right" },
                  { key: "expires", label: "Expires" },
                ]}
                rows={listed.map((row) => ({
                  key: row.id,
                  cells: {
                    granted: (
                      <span className="whitespace-nowrap text-xs">
                        {formatDateTimeYear(row.granted_at)}
                      </span>
                    ),
                    person: (
                      <code className="text-xs">{row.user_id.slice(0, 8)}</code>
                    ),
                    recipient: (
                      <span className="break-all">
                        {row.recipient_email}
                        {row.recipient_org && (
                          <span className="block text-xs text-muted-foreground">
                            {row.recipient_org}
                          </span>
                        )}
                      </span>
                    ),
                    purpose: (
                      <span className="block min-w-40 break-words">
                        {row.purpose}
                        {row.revoked_reason && (
                          <span className="mt-1 block text-xs text-destructive">
                            Revoked: {row.revoked_reason}
                          </span>
                        )}
                      </span>
                    ),
                    status: (
                      <Badge
                        variant={
                          row.status === "active" ? "default" : "secondary"
                        }
                      >
                        {row.status}
                      </Badge>
                    ),
                    opened: (
                      <>
                        {formatInt(row.access_count)}
                        {row.last_accessed_at && (
                          <span className="block text-xs text-muted-foreground">
                            {formatDate(row.last_accessed_at)}
                          </span>
                        )}
                      </>
                    ),
                    expires: formatDate(row.expires_at),
                  },
                }))}
              />
            </div>
          </div>
        );
      }}
    </ReadState>
  );
}
