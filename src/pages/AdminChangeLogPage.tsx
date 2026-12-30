import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Search } from "lucide-react";
import { fetchActivity, type ActivityRow } from "@/api/supabase/auditTrail.api";
import { ReadState } from "@/components/control/read-state";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { formatDateTimeYear } from "@/lib/os/format";

const DAY_OPTIONS = ["1", "3", "7", "30"];

export default function AdminChangeLogPage() {
  const [days, setDays] = useState("7");
  const [search, setSearch] = useState("");
  const [resourceType, setResourceType] = useState<string>("all");

  const listQuery = useQuery({
    queryKey: ["control", "admin-change-log", days],
    queryFn: () => fetchActivity(Number(days)),
    refetchInterval: 60_000,
  });
  const types = [
    ...new Set((listQuery.data?.rows ?? []).map((row) => row.resource_type)),
  ].sort();

  const matches = (row: ActivityRow): boolean => {
    if (resourceType !== "all" && row.resource_type !== resourceType)
      return false;
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      row.action.toLowerCase().includes(s) ||
      (row.resource_name ?? "").toLowerCase().includes(s) ||
      (row.resource_id ?? "").toLowerCase().includes(s) ||
      (row.admin_user_id ?? "").toLowerCase().includes(s)
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-end gap-2">
        <div className="w-32">
          <Label className="text-xs">Window</Label>
          <Select value={days} onValueChange={setDays}>
            <SelectTrigger>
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
          <Label className="text-xs">Resource type</Label>
          <Select value={resourceType} onValueChange={setResourceType}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {types.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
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
              placeholder="Action, resource, admin id…"
              className="pl-9"
            />
          </div>
        </div>
        <Button
          variant="outline"
          disabled={listQuery.isFetching}
          onClick={() => void listQuery.refetch()}
        >
          <RefreshCw className="mr-2 h-4 w-4" />
          Refresh
        </Button>
      </div>

      <Card variant="outlined" className="p-4">
        <ReadState query={listQuery} what="The change log" rows={8}>
          {({ total, rows }) => {
            const filtered = rows.filter(matches);
            return (
              <>
                <p className="mb-3 text-xs text-muted-foreground">
                  {filtered.length} shown.{" "}
                  {total > rows.length
                    ? `The newest ${rows.length} of ${total} actions in this period are read.`
                    : `${total} actions in this period.`}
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
                    {filtered.map((row) => (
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
                          {row.action}
                        </TableCell>
                        <TableCell className="text-sm">
                          <div className="text-foreground">
                            {row.resource_type}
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
                    {filtered.length === 0 && (
                      <TableRow>
                        <TableCell
                          colSpan={6}
                          className="py-8 text-center text-muted-foreground"
                        >
                          {rows.length === 0
                            ? "No admin action was logged in this period."
                            : "No action matches these filters."}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </>
            );
          }}
        </ReadState>
      </Card>
    </div>
  );
}
