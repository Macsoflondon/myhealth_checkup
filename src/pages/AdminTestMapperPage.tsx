import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getUnmappedTestCount } from "@/lib/admin/test-mapper.functions";
import { csvSafeRow } from "@/lib/csv-safe";
import {
  checkMapperKey,
  runTestMapper,
} from "@/api/supabase/testMapper.api";
import {
  completionRate as mappedShare,
  OPENAI_KEY_MISSING_MESSAGE,
  type MappingResult,
} from "@/lib/admin/test-mapper-result";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";
import {
  Loader2,
  CheckCircle,
  AlertCircle,
  XCircle,
  Download,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function AdminTestMapperPage() {
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<MappingResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confidenceThreshold, setConfidenceThreshold] = useState(75);
  const [batchSize, setBatchSize] = useState(10);
  const fetchUnmapped = useServerFn(getUnmappedTestCount);
  const unmappedQuery = useQuery({
    queryKey: ["admin-unmapped-test-count"],
    queryFn: () => fetchUnmapped(),
    staleTime: 60_000,
  });

  const keyQuery = useQuery({
    queryKey: ["admin-test-mapper-key"],
    queryFn: checkMapperKey,
    staleTime: 60_000,
    retry: false,
  });
  // The key is missing when the function says so, on the check or on a run.
  const [keyMissingOnRun, setKeyMissingOnRun] = useState(false);
  const keyMissing =
    keyQuery.data === "missing" ||
    (keyMissingOnRun && keyQuery.data !== "configured");
  const runDisabled = isRunning || keyMissing;

  const runMapper = async (dryRun: boolean) => {
    setIsRunning(true);
    setError(null);
    setResult(null);

    toast.info(
      `Starting AI test mapper in ${dryRun ? "dry run" : "live"} mode.`,
    );
    // runTestMapper never throws: a failure comes back with its message.
    const outcome = await runTestMapper({
      dryRun,
      batchSize,
      confidenceThreshold,
    });
    if (outcome.ok) {
      setKeyMissingOnRun(false);
      setResult(outcome.result);
      toast.success("AI test mapper completed.");
    } else {
      setKeyMissingOnRun(outcome.keyMissing);
      setError(outcome.message);
      toast.error(`Mapper failed: ${outcome.message}`);
    }
    setIsRunning(false);
  };

  const exportReviewQueue = () => {
    if (!result || result.review_needed.length === 0) return;

    const csvContent = [
      [
        "Provider",
        "Test Name",
        "Suggested Master Test",
        "Confidence",
        "Reasoning",
      ],
      ...result.review_needed.flatMap((item) =>
        item.suggestions.map((s) => [
          item.provider,
          item.test,
          s.master_test_name,
          `${s.confidence_score}%`,
          s.reasoning,
        ]),
      ),
    ]
      .map((row) => csvSafeRow(row))
      .join("\n");

    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `test-mapping-review-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
    toast.success("Review queue exported to CSV");
  };

  const completionRate = mappedShare(result);

  return (
    <div className="space-y-6">
      {result && result.review_needed.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button onClick={exportReviewQueue} variant="outline" size="sm">
            <Download className="mr-2 h-4 w-4" />
            Export Review Queue
          </Button>
        </div>
      )}

      {result && (
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Auto-mapping Progress</span>
            <span className="font-medium text-foreground">
              {completionRate}% of tests mapped
            </span>
          </div>
          <Progress value={completionRate} className="h-2" />
          <p className="text-xs text-muted-foreground">
            Target: 85%+ mapping rate (currently {result.high_confidence_mapped}
            /{result.total_processed})
          </p>
        </div>
      )}

      {keyMissing && (
        <div
          role="alert"
          className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
          <p className="min-w-0 text-sm font-medium text-foreground">
            {OPENAI_KEY_MISSING_MESSAGE}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="col-span-2 sm:col-span-1"
            disabled={keyQuery.isFetching}
            onClick={async () => {
              const { data } = await keyQuery.refetch();
              if (data === "configured") {
                setKeyMissingOnRun(false);
                setError(null);
              }
            }}
          >
            {keyQuery.isFetching ? "Checking" : "Check again"}
          </Button>
        </div>
      )}

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Configuration</CardTitle>
            <CardDescription>
              Adjust the confidence threshold and batch size for a mapping run.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="confidence">Confidence Threshold (%)</Label>
                <Input
                  id="confidence"
                  type="number"
                  min="60"
                  max="100"
                  value={confidenceThreshold}
                  onChange={(e) =>
                    setConfidenceThreshold(Number(e.target.value))
                  }
                  disabled={isRunning}
                />
                <p className="text-xs text-muted-foreground">
                  Minimum confidence for auto-mapping
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="batch">Batch Size</Label>
                <Input
                  id="batch"
                  type="number"
                  min="5"
                  max="20"
                  value={batchSize}
                  onChange={(e) => setBatchSize(Number(e.target.value))}
                  disabled={isRunning}
                />
                <p className="text-xs text-muted-foreground">
                  Tests processed per AI call (10 recommended)
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Execute mapping</CardTitle>
            <CardDescription>
              Run the AI test mapper to automatically create mappings between
              provider tests and master tests. Dry run mode previews results
              without making database changes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-4">
              <Button
                onClick={() => runMapper(true)}
                disabled={runDisabled}
                variant="outline"
                size="lg"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Running...
                  </>
                ) : (
                  "Run Dry Run (Preview)"
                )}
              </Button>

              <Button
                onClick={() => runMapper(false)}
                disabled={runDisabled}
                size="lg"
                variant="default"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Running...
                  </>
                ) : (
                  "Run Live Mapping"
                )}
              </Button>
            </div>

            <div className="bg-primary/10 border border-primary/20 rounded-lg p-4">
              <h4 className="font-semibold text-sm mb-2 flex items-center gap-2">
                <Zap className="h-4 w-4 text-primary" />
                How a mapping run works
              </h4>
              <div className="text-sm space-y-1 text-muted-foreground">
                <p>
                  • <strong>Dry Run First:</strong> Preview results and verify
                  AI accuracy before committing
                </p>
                <p>
                  • <strong>Live Mapping:</strong> Creates actual mappings in
                  database (≥{confidenceThreshold}% confidence)
                </p>
                <p>
                  • <strong>Manual Review:</strong> 60-
                  {confidenceThreshold - 1}% confidence tests flagged for review
                  (export CSV)
                </p>
                <p>
                  • <strong>Unmapped now:</strong>{" "}
                  {unmappedQuery.isPending
                    ? "Counting active tests without a mapping"
                    : unmappedQuery.data
                      ? `${unmappedQuery.data.unmapped.toLocaleString("en-GB")} of ${unmappedQuery.data.activeTests.toLocaleString("en-GB")} active provider tests have no mapping`
                      : "Live count unavailable"}
                </p>
                <p>
                  • Batch processing: {batchSize} tests per batch with 2s delays
                  between batches
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {error && !keyMissing && (
          <Card className="border-destructive">
            <CardHeader>
              <CardTitle className="flex items-center text-destructive">
                <XCircle className="mr-2 h-5 w-5" />
                Error
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-destructive">{error}</p>
            </CardContent>
          </Card>
        )}

        {result && (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <CheckCircle className="mr-2 h-5 w-5 text-green-600" />
                  Mapping Results
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="text-center p-4 bg-muted rounded-lg">
                    <div className="text-3xl font-bold text-foreground">
                      {result.total_processed}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      Total Processed
                    </div>
                  </div>
                  <div className="text-center p-4 bg-green-50 dark:bg-green-950 rounded-lg">
                    <div className="text-3xl font-bold text-green-600">
                      {result.high_confidence_mapped}
                    </div>
                    <div className="text-sm text-green-700 dark:text-green-400">
                      High Confidence
                    </div>
                    <div className="text-xs text-green-600 dark:text-green-500">
                      ≥{confidenceThreshold}% Auto-mapped
                    </div>
                  </div>
                  <div className="text-center p-4 bg-yellow-50 dark:bg-yellow-950 rounded-lg">
                    <div className="text-3xl font-bold text-yellow-600">
                      {result.medium_confidence_review}
                    </div>
                    <div className="text-sm text-yellow-700 dark:text-yellow-400">
                      Needs Review
                    </div>
                    <div className="text-xs text-yellow-600 dark:text-yellow-500">
                      60-{confidenceThreshold - 1}% Confidence
                    </div>
                  </div>
                  <div className="text-center p-4 bg-white rounded-lg">
                    <div className="text-3xl font-bold text-brand-navy">
                      {result.low_confidence_skipped}
                    </div>
                    <div className="text-sm text-brand-navy dark:text-brand-navy">
                      Skipped
                    </div>
                    <div className="text-xs text-brand-navy dark:text-brand-navy">
                      &lt;60% Confidence
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {result.mappings_created.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>High confidence mappings created</CardTitle>
                  <CardDescription>
                    {result.mappings_created.length} test mappings with ≥
                    {confidenceThreshold}% confidence
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {result.mappings_created.map((mapping, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-3 bg-muted rounded-lg"
                      >
                        <div className="flex-1">
                          <div className="font-medium text-sm">
                            {mapping.test}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {mapping.provider} → {mapping.master}
                          </div>
                        </div>
                        <Badge variant="default" className="ml-4">
                          {mapping.confidence}% match
                        </Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {result.review_needed.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center">
                    <AlertCircle className="mr-2 h-5 w-5 text-yellow-600" />
                    Medium Confidence - Manual Review Needed
                  </CardTitle>
                  <CardDescription>
                    {result.review_needed.length} tests require manual
                    verification (60-{confidenceThreshold - 1}% confidence)
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3 max-h-96 overflow-y-auto">
                    {result.review_needed.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-3 bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 rounded-lg"
                      >
                        <div className="font-medium text-sm mb-2">
                          {item.test}
                        </div>
                        <div className="text-xs text-muted-foreground mb-2">
                          Provider: {item.provider}
                        </div>
                        {item.suggestions.map((suggestion, sIdx) => (
                          <div
                            key={sIdx}
                            className="text-xs pl-4 border-l-2 border-yellow-400"
                          >
                            <div className="font-medium">
                              → {suggestion.master_test_name}
                            </div>
                            <div className="text-muted-foreground">
                              {suggestion.reasoning}
                            </div>
                            <Badge variant="outline" className="mt-1">
                              {suggestion.confidence_score}%
                            </Badge>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  );
}
