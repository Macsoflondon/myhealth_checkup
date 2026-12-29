import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Search } from "lucide-react";
import {
  confirmTestCategories,
  fetchCategoryReview,
  type CategoryChange,
  type CategoryConfirmResult,
  type CategoryReview,
  type CategoryReviewTest,
} from "@/api/supabase/categoryRules.api";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getProviderName } from "@/constants/providers";
import { CATEGORY_REVIEW_KEY, CategorySelect } from "./CategorySelect";

const tests = (count: number) => `${count} ${count === 1 ? "test" : "tests"}`;

/** The change a row would make, or null when it is already confirmed there. */
export function changeFor(
  test: CategoryReviewTest,
  chosen: string | undefined,
): CategoryChange | null {
  const to = chosen ?? test.proposed ?? test.current;
  if (!to || (test.decided_by === "confirmed" && to === test.current))
    return null;
  return { id: test.id, from: test.current, to };
}

/** What the check found, in one sentence. */
export function describeReview(review: CategoryReview, search: string): string {
  if (search)
    return review.matching === 0
      ? `No listed test matches "${search}".`
      : review.matching > review.tests.length
        ? `${tests(review.matching)} match "${search}". The newest ${review.tests.length} are shown.`
        : `${tests(review.matching)} ${review.matching === 1 ? "matches" : "match"} "${search}".`;
  if (review.open === 0)
    return `All ${tests(review.checked)} are on a confirmed page.`;
  return `${review.open} of ${tests(review.checked)} ${review.open === 1 ? "needs" : "need"} a look.`;
}

/**
 * Crux Control's category normaliser: shows the listed tests whose page nobody
 * has confirmed, or that are not on the page the rules give, and changes only
 * the ones an admin ticks and confirms.
 */
export function NormalizeCategoriesCard() {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  /** The search the list shows. Empty shows every test that needs a look. */
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [outcome, setOutcome] = useState<CategoryConfirmResult | null>(null);

  const review = useQuery({
    queryKey: [...CATEGORY_REVIEW_KEY, search],
    queryFn: () => fetchCategoryReview(search),
    staleTime: 0,
    retry: false,
  });

  const pages = review.data?.pages ?? [];
  const label = (slug: string | null) =>
    pages.find((page) => page.slug === slug)?.label ?? "No page";
  const rows = review.data?.tests ?? [];
  const changes = rows.flatMap((test) => {
    const change = ticked.has(test.id) ? changeFor(test, chosen[test.id]) : null;
    return change ? [{ test, change }] : [];
  });

  const confirm = useMutation({
    mutationFn: confirmTestCategories,
    onSuccess: async (result) => {
      setOutcome(result);
      setTicked(new Set());
      setChosen({});
      await queryClient.invalidateQueries({ queryKey: CATEGORY_REVIEW_KEY });
    },
  });

  const check = (event: FormEvent) => {
    event.preventDefault();
    const next = text.trim();
    setOutcome(null);
    setTicked(new Set());
    setChosen({});
    confirm.reset();
    if (next === search) void review.refetch();
    else setSearch(next);
  };

  const tick = (id: string, on: boolean) =>
    setTicked((previous) => {
      const next = new Set(previous);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Category normaliser</CardTitle>
        <CardDescription>
          Shows listed tests whose category page nobody has confirmed, or that
          are not on the page the rules give. Search to move any other test.
          Nothing changes until you tick tests and confirm.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          onSubmit={check}
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
        >
          <div className="flex-1 space-y-1">
            <Label htmlFor="category-search">
              Test or provider name (optional)
            </Label>
            <Input
              id="category-search"
              value={text}
              maxLength={100}
              onChange={(event) => setText(event.target.value)}
              placeholder="Leave empty to see what needs a look"
            />
          </div>
          <Button type="submit" disabled={review.isFetching}>
            {review.isFetching ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Search className="mr-2 h-4 w-4" />
            )}
            Check categories
          </Button>
        </form>

        {review.error && (
          <Alert variant="destructive">
            <AlertDescription>{review.error.message}</AlertDescription>
          </Alert>
        )}
        {confirm.error && (
          <Alert variant="destructive">
            <AlertDescription>
              {confirm.error.message} Check the list again to see what changed.
            </AlertDescription>
          </Alert>
        )}
        {outcome && (
          <Alert variant={outcome.refused > 0 ? "destructive" : "default"}>
            <AlertDescription>
              <p>
                {tests(outcome.confirmed)} confirmed.
                {outcome.refused > 0 && ` ${tests(outcome.refused)} not changed:`}
              </p>
              {outcome.refused > 0 && (
                <ul className="mt-1 list-disc pl-5">
                  {outcome.results
                    .filter((result) => !result.ok)
                    .map((result) => (
                      <li key={result.id}>
                        {result.test_name ?? "Unknown test"}: {result.problem}
                      </li>
                    ))}
                </ul>
              )}
            </AlertDescription>
          </Alert>
        )}

        {review.data && !review.error && (
          <p className="flex items-center gap-2 text-sm" role="status">
            {!search && review.data.open === 0 && (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            )}
            {describeReview(review.data, search)}
          </p>
        )}

        {rows.length > 0 && !review.error && (
          <>
            <ul className="divide-y rounded-md border">
              {rows.map((test) => {
                const pick = chosen[test.id] ?? test.proposed ?? "";
                const possible = changeFor(test, chosen[test.id]) !== null;
                return (
                  <li
                    key={test.id}
                    className="flex flex-col gap-3 p-3 text-sm md:flex-row md:items-center"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <Checkbox
                        aria-label={`Confirm ${test.test_name}`}
                        checked={possible && ticked.has(test.id)}
                        disabled={!possible || confirm.isPending}
                        onCheckedChange={(on) => tick(test.id, on === true)}
                      />
                      <div className="min-w-0">
                        <p className="break-words font-medium">
                          {test.url ? (
                            <a
                              href={test.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline-offset-4 hover:underline"
                            >
                              {test.test_name}
                            </a>
                          ) : (
                            test.test_name
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {getProviderName(test.provider_id)} · {test.reason}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">Now: {label(test.current)}</Badge>
                      <span aria-hidden="true">→</span>
                      <CategorySelect
                        pages={pages}
                        value={pick}
                        disabled={confirm.isPending}
                        label={`Page for ${test.test_name}`}
                        onChange={(slug) =>
                          setChosen((previous) => ({
                            ...previous,
                            [test.id]: slug,
                          }))
                        }
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            <Button
              disabled={changes.length === 0 || confirm.isPending}
              onClick={() => setConfirming(true)}
            >
              {confirm.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Confirm ticked tests ({changes.length})
            </Button>
          </>
        )}
      </CardContent>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Confirm the page of {tests(changes.length)}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Each test moves on the website within a minute and stays on that
              page through every price sync. You can move it again here.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-64 space-y-1 overflow-auto text-sm">
            {changes.map(({ test, change }) => (
              <li key={test.id}>
                {test.test_name} ({getProviderName(test.provider_id)}):{" "}
                {change.from === change.to
                  ? `stays on ${label(change.to)}`
                  : `${label(change.from)} → ${label(change.to)}`}
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirm.mutate(changes.map(({ change }) => change))}
            >
              Confirm {tests(changes.length)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
