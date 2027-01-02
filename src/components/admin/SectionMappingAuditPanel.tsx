import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import {
  fetchCategoryReview,
  fetchCategoryRules,
  saveCategoryRule,
  type CategoryPage,
  type CategoryRule,
} from "@/api/supabase/categoryRules.api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { BusyButton } from "@/components/control/busy-button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getProviderName } from "@/constants/providers";
import { toast } from "@/hooks/use-toast";
import { CATEGORY_REVIEW_KEY, testCount } from "@/lib/admin/category-review";
import { errorText } from "@/lib/admin/read-error";
import { ConfirmButton } from "@/components/control/confirm-button";
import { CategorySelect } from "./CategorySelect";

const RULES_KEY = ["control", "category-rules"];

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

/** The page's name as cards show it, or the stored value when no page has it. */
const pageName = (pages: CategoryPage[], slug: string): string =>
  pages.find((page) => page.slug === slug)?.label ?? (slug || "no page");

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
        <ConfirmButton
          size="sm"
          title={`Save this rule for ${getProviderName(provider)}?`}
          description={
            value === current ? (
              <p>
                Section <code className="break-all">{section}</code> stays on{" "}
                {pageName(pages, value)}. The review flag is cleared.
              </p>
            ) : (
              <p>
                Every {getProviderName(provider)} test in section{" "}
                <code className="break-all">{section}</code> moves from{" "}
                {pageName(pages, current)} to {pageName(pages, value)} on the
                public site at once. A test with its own confirmed page stays
                where it is.
              </p>
            )
          }
          confirmLabel="Save the rule"
          pending={busy}
          disabled={!value || (value === current && !confirmable)}
          onConfirm={() => onSave(value)}
        >
          Save rule
        </ConfirmButton>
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
        description: `${getProviderName(rule.provider_id)}, ${rule.source_section}: ${testCount(result.tests_moved)} moved.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: RULES_KEY }),
        queryClient.invalidateQueries({ queryKey: CATEGORY_REVIEW_KEY }),
      ]);
    },
    onError: (error) =>
      toast({
        title: "The rule was not saved",
        description: errorText(error),
        variant: "destructive",
      }),
  });

  const rules = useMemo(() => rulesQuery.data ?? [], [rulesQuery.data]);
  const pages = reviewQuery.data?.pages ?? [];
  const missing = reviewQuery.data?.sections_without_rule ?? [];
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
              page never moves.
              {rulesQuery.data &&
                ` ${rules.length} rules across ${byProvider.length} providers.`}
            </CardDescription>
          </div>
          <BusyButton
            size="sm"
            variant="outline"
            busy={loading}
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
          </BusyButton>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{errorText(error)}</AlertDescription>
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
                        note: `${testCount(section.tests)}, for example ${section.example}`,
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
