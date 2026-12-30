import { useQuery } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import {
  alertDeliveriesApi,
  type AlertDelivery,
} from "@/api/supabase/alertDeliveries.api";
import { alertTypeLabel } from "@/lib/admin/alert-types";
import { toReadError } from "@/lib/admin/read-error";
import { ReadState } from "@/components/control/read-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const RESULT: Record<
  AlertDelivery["outcome"],
  { label: string; variant: "secondary" | "destructive" }
> = {
  sent: { label: "Accepted", variant: "secondary" },
  no_recipient: { label: "No recipient", variant: "destructive" },
  refused: { label: "Refused", variant: "destructive" },
  failed: { label: "Failed", variant: "destructive" },
};

/** Resend's own sender: it reaches only the address that owns the Resend account. */
const TEST_SENDER = "onboarding@resend.dev";

const when = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/London",
});

/** The last ten attempts to email an alert, with what really happened to each. */
export function AlertDeliveriesCard() {
  const deliveries = useQuery({
    // Under "control", so an action elsewhere in Crux Control reads it again.
    queryKey: ["control", "alert-deliveries"],
    queryFn: async () => {
      const { data: rows, error } = await alertDeliveriesApi.recent();
      if (error) throw toReadError(error);
      return rows ?? [];
    },
    staleTime: 60_000,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mail className="h-4 w-4" aria-hidden="true" /> Latest alert emails
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <ReadState query={deliveries} what="The list of alert emails" rows={3}>
          {(data) =>
            data.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No alert email has been sent since this list began on
                29/12/2026.
              </p>
            ) : (
              <>
                {data[0]?.sender === TEST_SENDER && (
                  <p className="text-sm text-muted-foreground">
                    Alerts leave from Resend&apos;s test address, which reaches
                    only the owner of the Resend account. Verify
                    myhealthcheckup.co.uk in Resend to reach any other address.
                  </p>
                )}
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Sent (UK time)</TableHead>
                      <TableHead>Alert</TableHead>
                      <TableHead>Result</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {when.format(new Date(row.created_at))}
                        </TableCell>
                        <TableCell className="text-sm">
                          <span className="block break-words">
                            {row.subject}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {alertTypeLabel(row.alert_type)}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm">
                          <Badge variant={RESULT[row.outcome].variant}>
                            {RESULT[row.outcome].label}
                          </Badge>
                          {row.error && (
                            <span className="mt-1 block break-words text-xs text-muted-foreground">
                              {row.error}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </>
            )
          }
        </ReadState>
      </CardContent>
    </Card>
  );
}
