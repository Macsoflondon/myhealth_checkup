import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Link } from "@/lib/router-compat";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmButton } from "@/components/control/confirm-button";
import {
  DataTable,
  ErrorNote,
  LoadingRows,
  Panel,
  StatusPill,
  type StatusTone,
} from "@/components/os/ui";
import {
  addBundledTests,
  getTestUploadPlan,
} from "@/lib/admin/test-upload.functions";
import type { UploadPlanRow } from "@/lib/admin/test-upload-plan";
import { formatGbp, providerName } from "@/lib/os/format";

const PLAN_KEY = ["test-upload-plan"];

const STATE: Record<
  UploadPlanRow["state"],
  { tone: StatusTone; label: string }
> = {
  listed: { tone: "ok", label: "Already listed" },
  new: { tone: "warn", label: "Can be added" },
  refused: { tone: "idle", label: "Refused" },
};

const tests = (n: number): string => `${n} ${n === 1 ? "test" : "tests"}`;

export default function AdminTestUploadPage() {
  const queryClient = useQueryClient();
  const readPlan = useServerFn(getTestUploadPlan);
  const addTests = useServerFn(addBundledTests);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());

  const plan = useQuery({
    queryKey: PLAN_KEY,
    queryFn: () => readPlan(),
    staleTime: 0,
  });
  const add = useMutation({
    mutationFn: (ids: string[]) => addTests({ data: { ids } }),
    onSettled: () => {
      setTicked(new Set());
      return queryClient.invalidateQueries({ queryKey: PLAN_KEY });
    },
  });

  const rows = plan.data ?? [];
  const count = (state: UploadPlanRow["state"]) =>
    rows.filter((row) => row.state === state).length;
  const chosen = rows.filter(
    (row) => row.state === "new" && ticked.has(row.id),
  );
  const toggle = (id: string, on: boolean) =>
    setTicked((previous) => {
      const next = new Set(previous);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Prices come from{" "}
        <Link to="/control/scrapers" className="underline underline-offset-2">
          Price sync
        </Link>
        , which reads each provider's own site every six hours. This tab holds a
        short list written into the code. It can add a test that is missing from
        the catalogue and cannot change one that is listed.
      </p>

      {add.error && <ErrorNote error={add.error} />}
      {add.data && <AddedSummary results={add.data} />}

      <Panel
        title="Built-in list"
        subtitle={
          plan.data
            ? count("new") === 0
              ? `Nothing to add. ${tests(count("listed"))} already listed, ${count("refused")} refused.`
              : `${tests(count("new"))} can be added, ${count("listed")} already listed, ${count("refused")} refused.`
            : "Comparing the list with the live catalogue."
        }
        actions={
          count("new") > 0 && (
            <ConfirmButton
              size="sm"
              icon={<Plus aria-hidden />}
              disabled={chosen.length === 0}
              pending={add.isPending}
              title={`Add ${tests(chosen.length)} to the live catalogue?`}
              description={
                <>
                  <p>
                    Visitors see {chosen.length === 1 ? "it" : "them"} straight
                    away at the price below. The next price sync replaces that
                    price with the provider's own and fills in the rest.
                  </p>
                  <ul className="list-disc pl-5">
                    {chosen.map((row) => (
                      <li key={row.id}>
                        {row.name}, {providerName(row.providerId)},{" "}
                        {formatGbp(row.price)}
                      </li>
                    ))}
                  </ul>
                </>
              }
              confirmLabel={`Add ${tests(chosen.length)}`}
              onConfirm={() => add.mutate(chosen.map((row) => row.id))}
            >
              {chosen.length > 0
                ? `Add ${tests(chosen.length)}`
                : "Tick tests to add"}
            </ConfirmButton>
          )
        }
      >
        {plan.isLoading ? (
          <LoadingRows rows={8} />
        ) : plan.error ? (
          <ErrorNote error={plan.error} />
        ) : (
          <DataTable
            columns={[
              { key: "test", label: "Test" },
              { key: "provider", label: "Provider" },
              { key: "list", label: "List price", align: "right" },
              { key: "live", label: "Live price", align: "right" },
              { key: "state", label: "What happens" },
            ]}
            rows={rows.map((row) => ({
              key: row.id,
              cells: {
                test:
                  row.state === "new" ? (
                    <label className="flex min-h-10 items-center gap-2">
                      <Checkbox
                        checked={ticked.has(row.id)}
                        disabled={add.isPending}
                        onCheckedChange={(on) => toggle(row.id, on === true)}
                      />
                      {row.name}
                    </label>
                  ) : (
                    row.name
                  ),
                provider: providerName(row.providerId),
                list: formatGbp(row.price),
                live: formatGbp(row.livePrice),
                state: (
                  <div className="space-y-1">
                    <StatusPill tone={STATE[row.state].tone}>
                      {STATE[row.state].label}
                    </StatusPill>
                    <p className="text-xs text-muted-foreground">
                      {row.reason}
                    </p>
                  </div>
                ),
              },
            }))}
          />
        )}
      </Panel>
    </div>
  );
}

function AddedSummary({
  results,
}: {
  results: { id: string; name: string; ok: boolean; message: string }[];
}) {
  const added = results.filter((result) => result.ok);
  const failed = results.filter((result) => !result.ok);
  return (
    <div role="status" className="rounded-xl border bg-card p-4 text-sm">
      <p className="font-medium">
        {tests(added.length)} added, {failed.length} not added.
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
        {results.map((result) => (
          <li key={result.id}>
            {result.name}: {result.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
