import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Loader2, Sparkles } from "lucide-react";
import { saveMatches, suggestMatches } from "@/api/supabase/testMapper.api";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { getProviderName } from "@/constants/providers";
import { getUnmappedTestCount } from "@/lib/admin/test-mapper.functions";
import {
  countOf,
  startTicked,
  VERDICT_LABELS,
  type MatchSuggestion,
} from "@/lib/admin/test-mapper-result";
import { csvSafeRow } from "@/lib/csv-safe";

const COUNT_KEY = ["admin-unmapped-test-count"];
const STEPS = [5, 10, 20];

function downloadCsv(suggestions: readonly MatchSuggestion[]) {
  const csv = [
    ["Provider", "Test", "Suggested master test", "Verdict", "Reason"],
    ...suggestions.map(({ test, master, verdict, reason }) => [
      getProviderName(test.provider_id),
      test.name,
      master?.name ?? "",
      VERDICT_LABELS[verdict],
      reason,
    ]),
  ]
    .map((row) => csvSafeRow(row))
    .join("\n");
  const url = window.URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `test-mapping-suggestions-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  window.URL.revokeObjectURL(url);
}

/**
 * Crux Control's test mapper: suggests a master test for listed tests that
 * have none, and saves only the suggestions an admin ticks and confirms.
 */
export default function AdminTestMapperPage() {
  const queryClient = useQueryClient();
  const countUnmapped = useServerFn(getUnmappedTestCount);
  const count = useQuery({
    queryKey: COUNT_KEY,
    queryFn: () => countUnmapped(),
    staleTime: 60_000,
  });
  const [step, setStep] = useState(10);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);

  const suggest = useMutation({
    mutationFn: suggestMatches,
    onSuccess: ({ suggestions }) => setTicked(startTicked(suggestions)),
  });
  const save = useMutation({
    mutationFn: saveMatches,
    onSuccess: async () => {
      setTicked(new Set());
      await queryClient.invalidateQueries({ queryKey: COUNT_KEY });
    },
  });

  const rows = suggest.data?.suggestions ?? [];
  const next = suggest.data?.next ?? null;
  const chosen = rows.flatMap(({ test, master }) =>
    master && ticked.has(test.id) ? [{ test, master }] : [],
  );
  const busy = suggest.isPending || save.isPending;

  const run = (after: string | null) => {
    save.reset();
    suggest.mutate({ limit: step, after });
  };
  const tick = (id: string, on: boolean) =>
    setTicked((previous) => {
      const now = new Set(previous);
      if (on) now.add(id);
      else now.delete(id);
      return now;
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Suggest master tests</CardTitle>
        <CardDescription>
          The promotion job maps a test whose name matches a master test. For
          the rest, this tool compares names and biomarkers with Claude and
          suggests a match. Nothing is saved until you tick suggestions and
          confirm.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm" role="status">
          {count.isPending
            ? "Counting listed tests without a mapping."
            : count.data
              ? `${count.data.unmapped.toLocaleString("en-GB")} of ${count.data.activeTests.toLocaleString("en-GB")} listed tests have no mapping.`
              : "The live count is not available."}
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="mapper-step">Tests to compare</Label>
            <select
              id="mapper-step"
              value={step}
              disabled={busy}
              onChange={(event) => setStep(Number(event.target.value))}
              className="block h-10 rounded-md border bg-background px-3 text-sm"
            >
              {STEPS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
          <Button disabled={busy} onClick={() => run(null)}>
            {suggest.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="mr-2 h-4 w-4" />
            )}
            {suggest.isPending ? "Comparing tests" : "Suggest matches"}
          </Button>
          {next && (
            <Button variant="outline" disabled={busy} onClick={() => run(next)}>
              Next {step} tests
            </Button>
          )}
          {rows.length > 0 && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => downloadCsv(rows)}
            >
              <Download className="mr-2 h-4 w-4" />
              Export CSV
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Each press makes one request to Claude, which can take a minute and
          uses Lovable AI credits.
        </p>

        {suggest.error && (
          <Alert variant="destructive">
            <AlertDescription>{suggest.error.message}</AlertDescription>
          </Alert>
        )}
        {save.error && (
          <Alert variant="destructive">
            <AlertDescription>
              {save.error.message} Suggest matches again to see what was saved.
            </AlertDescription>
          </Alert>
        )}
        {save.data && (
          <Alert
            variant={save.data.refused.length > 0 ? "destructive" : "default"}
          >
            <AlertDescription>
              <p>
                {countOf(save.data.saved, "mapping")} saved.
                {save.data.refused.length > 0 &&
                  ` ${countOf(save.data.refused.length, "mapping")} not saved:`}
              </p>
              {save.data.refused.length > 0 && (
                <ul className="mt-1 list-disc pl-5">
                  {save.data.refused.map(({ test, reason }) => (
                    <li key={test}>
                      {test}: {reason}
                    </li>
                  ))}
                </ul>
              )}
            </AlertDescription>
          </Alert>
        )}

        {suggest.data && rows.length === 0 && (
          <p className="text-sm">Every listed test has a mapping.</p>
        )}
        {rows.length > 0 && !save.data && (
          <>
            <ul className="divide-y rounded-md border">
              {rows.map(({ test, master, verdict, reason, by }) => (
                <li
                  key={test.id}
                  className="flex items-start gap-3 p-3 text-sm"
                >
                  <Checkbox
                    aria-label={`Map ${test.name}`}
                    checked={ticked.has(test.id)}
                    disabled={!master || busy}
                    onCheckedChange={(on) => tick(test.id, on === true)}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="break-words font-medium">
                      {test.name}{" "}
                      <span className="font-normal text-muted-foreground">
                        ({getProviderName(test.provider_id)})
                      </span>
                    </p>
                    {master && (
                      <p className="break-words">
                        <span aria-hidden="true">→</span> {master.name}{" "}
                        <span className="text-muted-foreground">
                          ({master.category})
                        </span>
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {reason} {by === "ai" ? "(Claude)" : "(Name rule)"}
                    </p>
                  </div>
                  <Badge
                    variant={verdict === "same" ? "default" : "outline"}
                    className="shrink-0"
                  >
                    {VERDICT_LABELS[verdict]}
                  </Badge>
                </li>
              ))}
            </ul>
            <Button
              disabled={chosen.length === 0 || busy}
              onClick={() => setConfirming(true)}
            >
              {save.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Save ticked mappings ({chosen.length})
            </Button>
          </>
        )}
      </CardContent>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Save {countOf(chosen.length, "mapping")}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Each test is linked to its master test and keeps that link through
              every price sync. The saved list is kept in the admin activity
              log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-64 space-y-1 overflow-auto text-sm">
            {chosen.map(({ test, master }) => (
              <li key={test.id}>
                {test.name} ({getProviderName(test.provider_id)}) →{" "}
                {master.name}
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                save.mutate(
                  chosen.map(({ test, master }) => ({
                    test_id: test.id,
                    master_id: master.id,
                  })),
                )
              }
            >
              Save {countOf(chosen.length, "mapping")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
