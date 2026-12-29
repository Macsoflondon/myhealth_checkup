import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import {
  fetchCategoryReview,
  fetchCategoryRules,
  saveCategoryRule,
  type CategoryPage,
  type CategoryReviewTest,
  type CategoryRule,
} from "@/api/supabase/categoryRules.api";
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
import { getProviderName } from "@/constants/providers";
import { toast } from "@/hooks/use-toast";
import { CATEGORY_REVIEW_KEY, CategorySelect } from "./CategorySelect";

const RULES_KEY = ["category-rules"];

export interface SectionWithoutRule {
  provider_id: string;
  source_section: string;
  tests: number;
  example: string;
}

/** Provider sections that placed no test, because nobody wrote a rule for them. */
export function sectionsWithoutRule(
  tests: readonly CategoryReviewTest[],
): SectionWithoutRule[] {
  const found = new Map<string, SectionWithoutRule>();
  for (const test of tests) {
    if (test.decided_by !== "none" || !test.source_section) continue;
    const key = `${test.provider_id}/${test.source_section}`;
    const entry = found.get(key);
    if (entry) entry.tests += 1;
    else
      found.set(key, {
        provider_id: test.provider_id,
        source_section: test.source_section,
        tests: 1,
        example: test.test_name,
      });
  }
  return [...found.values()].sort((a, b) => b.tests - a.tests);
}

interface RuleRowProps {
  provider: string;
  section: string;
  /** The page the rule gives now, if there is a rule. */
  current: string;
  note?: string;
  pages: CategoryPage[];
  busy: boolean;
  /** Allows saving the page as it is, to clear a review flag. */
  confirmable?: boolean;
  onSave: (category: string) => void;
}

function RuleRow({
  provider,
  section,
  current,
  note,
  pages,
  busy,
  confirmable = false,
  onSave,
}: RuleRowProps) {
  const [chosen, setChosen] = useState<string | null>(null);
  const value = chosen ?? current;
  return (
    <li className="flex flex-col gap-2 p-2 text-sm sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <Badge variant="outline">{getProviderName(provider)}</Badge>{" "}
        <code className="break-all text-xs">{section}</code>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      <div className="flex items-center gap-2">
        <CategorySelect
          pages={pages}
          value={value}
          onChange={setChosen}
          disabled={busy}
          label={`Page for ${getProviderName(provider)} section ${section}`}
        />
        <Button
          size="sm"
          disabled={busy || !value || (value === current && !confirmable)}
          onClick={() => onSave(value)}
        >
          Save rule
        </Button>
      </div>
    </li>
  );
}

const Section = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <div>
    <h4 className="mb-2 text-sm font-semibold">{title}</h4>
    {children}
  </div>
);

/** The rules that place a new test by the section its provider gives. */
export function SectionMappingAuditPanel() {
  const queryClient = useQueryClient();
  const rulesQuery = useQuery({
    queryKey: RULES_KEY,
    queryFn: fetchCategoryRules,
    retry: false,
  });
  const reviewQuery = useQuery({
    queryKey: [...CATEGORY_REVIEW_KEY, ""],
    queryFn: () => fetchCategoryReview(),
    staleTime: 0,
    retry: false,
  });

  const save = useMutation({
    mutationFn: saveCategoryRule,
    onSuccess: async (result, rule) => {
      toast({
        title: "Rule saved",
        description: `${getProviderName(rule.provider_id)}, ${rule.source_section}: ${result.tests_moved} ${result.tests_moved === 1 ? "test" : "tests"} moved.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: RULES_KEY }),
        queryClient.invalidateQueries({ queryKey: CATEGORY_REVIEW_KEY }),
      ]);
    },
    onError: (error) =>
      toast({
        title: "The rule was not saved",
        description: error.message,
        variant: "destructive",
      }),
  });

  const rules = useMemo(() => rulesQuery.data ?? [], [rulesQuery.data]);
  const pages = reviewQuery.data?.pages ?? [];
  const missing = sectionsWithoutRule(reviewQuery.data?.tests ?? []);
  const waiting = rules.filter((rule) => rule.needs_review);
  const byProvider = useMemo(() => {
    const groups = new Map<string, CategoryRule[]>();
    for (const rule of rules)
      groups.set(rule.provider_id, [
        ...(groups.get(rule.provider_id) ?? []),
        rule,
      ]);
    return [...groups.entries()];
  }, [rules]);

  const loading = rulesQuery.isFetching || reviewQuery.isFetching;
  const error = rulesQuery.error ?? reviewQuery.error;
  const row = (
    rule: Pick<CategoryRule, "provider_id" | "source_section">,
    current: string,
    extra: { note?: string; confirmable?: boolean } = {},
  ) => (
    <RuleRow
      key={`${rule.provider_id}/${rule.source_section}/${current}`}
      provider={rule.provider_id}
      section={rule.source_section}
      current={current}
      pages={pages}
      busy={save.isPending}
      {...extra}
      onSave={(canonical_category) =>
        save.mutate({
          provider_id: rule.provider_id,
          source_section: rule.source_section,
          canonical_category,
        })
      }
    />
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <CardTitle className="text-lg">Category rules</CardTitle>
            <CardDescription>
              A rule places a new test by the section its provider gives. Saving
              a rule moves the tests it governs at once. A test with a confirmed
              page never moves. {rules.length} rules across {byProvider.length}{" "}
              providers.
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => {
              void rulesQuery.refetch();
              void reviewQuery.refetch();
            }}
          >
            {loading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-2 h-4 w-4" />
            )}
            Check again
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        ) : (
          rulesQuery.data &&
          reviewQuery.data && (
            <>
              {missing.length === 0 && waiting.length === 0 && (
                <Alert>
                  <CheckCircle2 className="h-4 w-4" />
                  <AlertDescription>
                    Every section that places a test has a checked rule.
                  </AlertDescription>
                </Alert>
              )}
              {missing.length > 0 && (
                <Section title={`Sections with no rule (${missing.length})`}>
                  <ul className="divide-y rounded-md border">
                    {missing.map((section) =>
                      row(section, "", {
                        note: `${section.tests} ${section.tests === 1 ? "test" : "tests"}, for example ${section.example}`,
                      }),
                    )}
                  </ul>
                </Section>
              )}
              {waiting.length > 0 && (
                <Section title={`Rules to check (${waiting.length})`}>
                  <ul className="divide-y rounded-md border">
                    {waiting.map((rule) =>
                      row(rule, rule.canonical_category, { confirmable: true }),
                    )}
                  </ul>
                </Section>
              )}
              <Section title="All rules">
                <div className="space-y-2">
                  {byProvider.map(([provider, providerRules]) => (
                    <details key={provider} className="rounded-md border">
                      <summary className="cursor-pointer p-2 text-sm">
                        {getProviderName(provider)} ({providerRules.length})
                      </summary>
                      <ul className="divide-y border-t">
                        {providerRules.map((rule) =>
                          row(rule, rule.canonical_category),
                        )}
                      </ul>
                    </details>
                  ))}
                </div>
              </Section>
            </>
          )
        )}
      </CardContent>
    </Card>
  );
}
