import { useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import {
  fetchActivity,
  type ActivityColumn,
} from "@/api/supabase/auditTrail.api";
import { OlderButton } from "@/components/control/older-button";
import { ReadState } from "@/components/control/read-state";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BusyButton } from "@/components/control/busy-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePagedRead, useSettled } from "@/hooks/os/use-paged-read";
import {
  actionLabel,
  RESOURCE_LABELS,
  resourceLabel,
} from "@/lib/admin/change-log-labels";
import { formatDateTimeYear, formatInt } from "@/lib/os/format";

const DAY_OPTIONS = ["1", "3", "7", "30", "90", "400"];
const ROWS_A_PAGE = 100;
const SEARCH_COLUMNS: { value: ActivityColumn; label: string }[] = [
  { value: "action", label: "Action" },
  { value: "resource_name", label: "Resource name" },
  { value: "resource_id", label: "Resource id" },
  { value: "admin_user_id", label: "Admin id" },
];
const RESOURCE_TYPES = Object.entries(RESOURCE_LABELS).sort(([, a], [, b]) =>
  a.localeCompare(b),
);

export default function AdminChangeLogPage() {
  const [days, setDays] = useState("7");
  const [search, setSearch] = useState("");
  const [resourceType, setResourceType] = useState<string>("all");

  const [column, setColumn] = useState<ActivityColumn>("action");
  const text = useSettled(search).trim();
  const log = usePagedRead(
    [
      "control",
      "admin-change-log",
      days,
      resourceType,
      text ? column : null,
      text,
    ],
    (before) =>
      fetchActivity({
        days: Number(days),
        resourceType: resourceType === "all" ? undefined : resourceType,
        find: text ? { column, text } : undefined,
        before,
        limit: ROWS_A_PAGE,
      }),
  );
  const listQuery = log.query;
  const filtered = resourceType !== "all" || text !== "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-end gap-2">
        <div className="w-32">
          <Label className="text-xs" htmlFor="chg-window">
            Period
          </Label>
          <Select value={days} onValueChange={setDays}>
            <SelectTrigger id="chg-window">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DAY_OPTIONS.map((d) => (
                <SelectItem key={d} value={d}>
                  {d} day{d === "1" ? "" : "s"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-48">
          <Label className="text-xs" htmlFor="chg-type">
            Resource type
          </Label>
          <Select value={resourceType} onValueChange={setResourceType}>
            <SelectTrigger id="chg-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {RESOURCE_TYPES.map(([type, label]) => (
                <SelectItem key={type} value={type}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <Label className="text-xs" htmlFor="chg-column">
            Search in
          </Label>
          <Select
            value={column}
            onValueChange={(value) => setColumn(value as ActivityColumn)}
          >
            <SelectTrigger id="chg-column">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SEARCH_COLUMNS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0 flex-1 basis-52">
          <Label className="text-xs" htmlFor="chg-search">
            Search
          </Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="chg-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              maxLength={80}
              placeholder={
                column === "admin_user_id" ? "The whole admin id" : "Search"
              }
              className="pl-9"
            />
          </div>
        </div>
        <BusyButton
          variant="outline"
          busy={listQuery.isFetching}
          onClick={() => void listQuery.refetch()}
        >
          <RefreshCw className="mr-2 h-4 w-4" />
          Refresh
        </BusyButton>
      </div>

      <Card variant="outlined" className="p-4">
        <ReadState query={listQuery} what="The change log" rows={8}>
          {({ total, rows }) => {
            return (
              <>
                <p className="mb-3 text-xs text-muted-foreground">
                  {listQuery.isPlaceholderData
                    ? "Reading the actions that match."
                    : `${formatInt(rows.length)} of ${formatInt(Math.max(total, rows.length))} actions listed, newest first.`}
                </p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Admin</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Resource</TableHead>
                      <TableHead>Result</TableHead>
                      <TableHead>Diff</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {formatDateTimeYear(row.created_at)}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {row.admin_user_id
                            ? row.admin_user_id.slice(0, 8) + "…"
                            : "system"}
                        </TableCell>
                        <TableCell className="text-sm text-foreground">
                          {actionLabel(row.action) ?? row.action}
                          {actionLabel(row.action) && (
                            <div className="break-all font-mono text-xs text-muted-foreground">
                              {row.action}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">
                          <div className="text-foreground">
                            {resourceLabel(row.resource_type)}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {row.resource_name ?? row.resource_id ?? "–"}
                          </div>
                        </TableCell>
                        <TableCell>
                          {row.success === false ? (
                            <Badge className="bg-error text-error-foreground">
                              Failed
                            </Badge>
                          ) : row.success === null ? (
                            <Badge variant="secondary">Not recorded</Badge>
                          ) : (
                            <Badge className="bg-primary-container text-primary-on-container">
                              OK
                            </Badge>
                          )}
                          {row.error_message && (
                            <div className="mt-1 max-w-xs text-xs text-error">
                              {row.error_message}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="max-w-md">
                          {row.old_value != null || row.new_value != null ? (
                            <details className="text-xs">
                              <summary className="cursor-pointer text-muted-foreground">
                                show
                              </summary>
                              <div className="mt-1 grid gap-1 md:grid-cols-2">
                                {row.old_value != null && (
                                  <div>
                                    <div className="text-[10px] uppercase text-muted-foreground">
                                      Old
                                    </div>
                                    <pre className="max-h-32 overflow-y-auto rounded bg-muted/30 p-1 text-[11px]">
                                      {JSON.stringify(row.old_value, null, 2)}
                                    </pre>
                                  </div>
                                )}
                                {row.new_value != null && (
                                  <div>
                                    <div className="text-[10px] uppercase text-muted-foreground">
                                      New
                                    </div>
                                    <pre className="max-h-32 overflow-y-auto rounded bg-muted/30 p-1 text-[11px]">
                                      {JSON.stringify(row.new_value, null, 2)}
                                    </pre>
                                  </div>
                                )}
                              </div>
                            </details>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              –
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                    {rows.length === 0 && (
                      <TableRow>
                        <TableCell
                          colSpan={6}
                          className="py-8 text-center text-muted-foreground"
                        >
                          {filtered
                            ? "No action matches these filters."
                            : "No admin action was logged in this period."}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                <div className="mt-3">
                  <OlderButton
                    shown={rows.length}
                    total={total}
                    noun="actions"
                    hasOlder={log.hasOlder}
                    loading={log.loadingOlder}
                    onOlder={log.loadOlder}
                  />
                </div>
              </>
            );
          }}
        </ReadState>
      </Card>
    </div>
  );
}
