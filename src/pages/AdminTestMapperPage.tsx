import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, ExternalLink, Sparkles } from "lucide-react";
import {
  fetchMapperCounts,
  moveTest,
  suggestMatches,
} from "@/api/supabase/testMapper.api";
import { BusyButton } from "@/components/control/busy-button";
import { ConfirmButton } from "@/components/control/confirm-button";
import { ReadState } from "@/components/control/read-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { getProviderName } from "@/constants/providers";
import { onlyIn } from "@/lib/admin/biomarker-comparison";
import { errorText } from "@/lib/admin/read-error";
import {
  VERDICT_LABELS,
  type ComparedTest,
  type MatchSuggestion,
} from "@/lib/admin/test-mapper-result";
import { csvSafeRow } from "@/lib/csv-safe";
import { formatGbp, formatInt } from "@/lib/os/format";

const COUNTS_KEY = ["control", "test-mapper-counts"];
const STEPS = [5, 10, 20];
const ASKING =
  "This makes one request to Claude with the names and biomarkers of the tests. It can take a minute and uses Lovable AI credits. It changes nothing.";

function downloadCsv(suggestions: readonly MatchSuggestion[]) {
  const csv = [
    [
      "Provider",
      "Test",
      "Price",
      "Suggested master test",
      "Tests on it",
      "Verdict",
      "Reason",
    ],
    ...suggestions.map(({ test, master, verdict, reason }) => [
      getProviderName(test.provider_id),
      test.name,
      test.price ?? "",
      master?.name ?? "",
      (master?.tests ?? [])
        .map((other) => `${getProviderName(other.provider_id)}: ${other.name}`)
        .join("; "),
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

const biomarkerText = ({ biomarkers, biomarker_count }: ComparedTest) => {
  const count = biomarkers.length || biomarker_count;
  return count === null
    ? "Biomarkers not stated"
    : `${formatInt(count)} ${count === 1 ? "biomarker" : "biomarkers"}`;
};

/** One test as the site lists it. Names the other side lacks are in bold. */
function TestFacts({
  test,
  others,
}: {
  test: ComparedTest;
  others: readonly ComparedTest[];
}) {
  const known = others.filter((other) => other.biomarkers.length > 0);
  const missing = onlyIn(
    test.biomarkers,
    known.flatMap((other) => other.biomarkers),
  );
  return (
    <div className="min-w-0 space-y-1 rounded-lg border bg-muted/20 p-3 text-sm">
      <p className="break-words font-medium text-foreground">{test.name}</p>
      <p className="text-xs text-muted-foreground">
        {getProviderName(test.provider_id)}
        {" · "}
        {test.price === null
          ? "Price not stated"
          : `Listed price ${formatGbp(test.price)}`}
        {" · "}
        {biomarkerText(test)}
      </p>
      {test.biomarkers.length > 0 && (
        <p className="break-words text-foreground">
          {test.biomarkers.map((name, index) => (
            <span key={`${index}:${name}`}>
              {index > 0 && ", "}
              {known.length > 0 && missing.has(name) ? (
                <strong>{name}</strong>
              ) : (
                name
              )}
            </span>
          ))}
        </p>
      )}
      {test.url && (
        <a
          href={test.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs underline underline-offset-2"
        >
          Open the provider's page
          <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      )}
    </div>
  );
}

/** Both sides of a suggestion, for the list and for the question. */
function SideBySide({
  test,
  tests,
}: {
  test: ComparedTest;
  tests: readonly ComparedTest[];
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <TestFacts test={test} others={tests} />
      <div className="min-w-0 space-y-3">
        {tests.map((other) => (
          <TestFacts
            key={`${other.provider_id}:${other.name}`}
            test={other}
            others={[test]}
          />
        ))}
      </div>
    </div>
  );
}

function SuggestionRow({ item }: { item: MatchSuggestion }) {
  const queryClient = useQueryClient();
  const [onMaster, setOnMaster] = useState(item.test.master_id);
  const move = useMutation({
    mutationFn: moveTest,
    onSuccess: (moved) => {
      setOnMaster(moved.to_master_id);
      return queryClient.invalidateQueries({ queryKey: ["control"] });
    },
  });
  const { test, master, verdict, reason, by } = item;
  const joined = master !== null && onMaster === master.id;

  return (
    <li className="space-y-3 p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="break-words font-medium">
            {test.name}{" "}
            <span className="font-normal text-muted-foreground">
              ({getProviderName(test.provider_id)})
            </span>
          </h3>
          {master && (
            <p className="break-words">
              Suggested master test: {master.name}{" "}
              <span className="text-muted-foreground">({master.category})</span>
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
      </div>
      {master && (
        <>
          <SideBySide test={test} tests={master.tests} />
          <div className="flex flex-wrap items-center gap-3">
            {joined ? (
              <>
                <p role="status">
                  Saved. This test is now on {master.name}, and the change log
                  has a row for it.
                </p>
                <ConfirmButton
                  size="sm"
                  variant="outline"
                  className="h-10"
                  pending={move.isPending}
                  title={`Put ${test.name} back?`}
                  description="It goes back to the master test it was on before, where it sits alone."
                  confirmLabel="Put it back"
                  onConfirm={() =>
                    move.mutate({
                      test_id: test.id,
                      from_id: master.id,
                      to_id: test.master_id,
                    })
                  }
                >
                  Put it back
                </ConfirmButton>
              </>
            ) : (
              <ConfirmButton
                size="sm"
                variant="outline"
                className="h-10"
                pending={move.isPending}
                title="Are these the same kind of test?"
                description={
                  <>
                    <p>
                      This puts {test.name} on the master test {master.name},
                      beside the {master.tests.length === 1 ? "test" : "tests"}{" "}
                      shown. Read both lists first. The promotion job keeps your
                      choice.
                    </p>
                    <SideBySide test={test} tests={master.tests} />
                  </>
                }
                confirmLabel="Yes, group them"
                onConfirm={() =>
                  move.mutate({
                    test_id: test.id,
                    from_id: test.master_id,
                    to_id: master.id,
                  })
                }
              >
                Group these tests
              </ConfirmButton>
            )}
            {move.error && (
              <p role="alert" className="break-words text-destructive">
                {errorText(move.error)}
              </p>
            )}
          </div>
        </>
      )}
    </li>
  );
}

/**
 * Crux Control's test mapper: finds listed tests that sit alone on their master
 * test, suggests another provider's test of the same kind, and groups the two
 * when an admin has read both and says so.
 */
export default function AdminTestMapperPage() {
  const counts = useQuery({
    queryKey: COUNTS_KEY,
    queryFn: fetchMapperCounts,
    staleTime: 60_000,
  });
  const [step, setStep] = useState(10);
  const suggest = useMutation({ mutationFn: suggestMatches });

  const rows = suggest.data?.suggestions ?? [];
  const next = suggest.data?.next ?? null;
  const busy = suggest.isPending;
  const run = (after: string | null) => suggest.mutate({ limit: step, after });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Group the same tests</CardTitle>
        <CardDescription>
          A master test groups the same kind of test from different providers.
          The promotion job groups tests whose names match. For a test that sits
          alone, Claude compares its name and biomarkers with other providers'
          tests and suggests one. You read both and decide, one test at a time.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ReadState query={counts} what="The test counts" rows={1}>
          {({ listed, alone, grouped, unlinked }) => (
            <p className="text-sm" role="status">
              {formatInt(alone)} of {formatInt(listed)} listed tests sit alone
              on their master test. {formatInt(grouped)} share one.
              {unlinked > 0 &&
                ` ${formatInt(unlinked)} have none yet: the next promotion run links them.`}
            </p>
          )}
        </ReadState>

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
          <ConfirmButton
            pending={busy}
            icon={<Sparkles aria-hidden />}
            title={`Compare the first ${step} tests?`}
            description={ASKING}
            confirmLabel="Compare them"
            onConfirm={() => run(null)}
          >
            {busy ? "Comparing tests" : "Suggest matches"}
          </ConfirmButton>
          {next && (
            <ConfirmButton
              variant="outline"
              disabled={busy}
              title={`Compare the next ${step} tests?`}
              description={ASKING}
              confirmLabel="Compare them"
              onConfirm={() => run(next)}
            >
              Next {step} tests
            </ConfirmButton>
          )}
          {rows.length > 0 && (
            <BusyButton
              variant="outline"
              disabled={busy}
              onClick={() => downloadCsv(rows)}
            >
              <Download className="mr-2 h-4 w-4" />
              Export CSV
            </BusyButton>
          )}
        </div>

        {suggest.error && (
          <Alert variant="destructive">
            <AlertDescription>{errorText(suggest.error)}</AlertDescription>
          </Alert>
        )}
        {suggest.data && rows.length === 0 && (
          <p className="text-sm">No test sits alone on its master test.</p>
        )}
        {rows.length > 0 && (
          <>
            <p className="text-xs text-muted-foreground">
              Names in bold are missing from the other side, or spelt
              differently there.
            </p>
            <ul className="divide-y rounded-md border">
              {rows.map((item) => (
                <SuggestionRow key={item.test.id} item={item} />
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
