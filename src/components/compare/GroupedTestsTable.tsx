import { providerUrlRel } from "@/lib/affiliate/commission-disclosure";
import { TURNAROUND_NOT_STATED } from "@/lib/resolve-test-fields";
import { getTestDetailUrl } from "@/utils/providerRoutes";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { countLabel } from "@/lib/count-label";
import React, { useId, useState, useMemo } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  Heart,
  Clock,
  Beaker,
  Home,
  Building2,
  Stethoscope,
  ChevronDown,
  ChevronRight,
  ArrowUpDown,
  Users,
} from "lucide-react";
import {
  ShowMoreTests,
  useShownTests,
} from "@/components/common/ShowMoreTests";
import { TestLinksWithoutScript } from "@/components/common/TestLinksWithoutScript";
import { cn } from "@/lib/utils";
import { canBookDirect } from "@/lib/booking-link-state";
import { bookingWords } from "@/lib/booking-words";
import { SoldOutNotice } from "@/components/tests/SoldOutNotice";
import { SOLD_OUT_LABEL } from "@/lib/stock";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import { ProviderTestRow } from "@/hooks/queries/useProvidersByTestType";
import { getProviderLogo, getProviderName } from "@/constants/providers";
import {
  DEFAULT_GROUPED_SORT,
  GROUPED_SORTS,
  labelOf,
  type GroupedSort,
} from "@/lib/listing-order";
import { priceHeadline, wholePrice } from "@/lib/collection-routes";
import { clinicalReviewCell } from "@/lib/clinical-review";
import { useReviewFacts } from "@/hooks/queries/useReviewFacts";
import { RoutePrices } from "./route-prices";

interface GroupedTestsTableProps {
  tests: ProviderTestRow[];
  title?: string;
  onFavorite?: (testId: string) => void;
  favoriteIds?: string[];
}

type SortDirection = "asc" | "desc";

interface TestGroup {
  normalisedName: string;
  displayName: string;
  category: string | undefined;
  providers: ProviderTestRow[];
  /** Lowest and highest headline price. Null when none is stated. */
  lowestPrice: number | null;
  highestPrice: number | null;
  /** Lowest price that covers taking the sample. */
  bestWholePrice: number | null;
  /** True when every provider's test in the group is sold out. */
  allSoldOut: boolean;
  /** The fewest and the most biomarkers the group's tests state. */
  biomarkers: { least: number; most: number } | null;
  /** What the group's tests measure, in words, or null when none says. */
  measured: string | null;
  /** How many different providers sell a test in the group. */
  providerCount: number;
}

/** The price each row shows: its cheapest collection route. */
const shownPrice = (test: ProviderTestRow): number | null =>
  priceHeadline(test).amount;

/**
 * What a group's tests measure: the one figure they share, or the fewest and
 * the most. Until 31/12/2026 this was an average, a number no provider states.
 */
const measuredByGroup = (
  tests: readonly ProviderTestRow[],
  stated: TestGroup["biomarkers"],
): string | null => {
  const labels = new Set(tests.flatMap((test) => test.countLabel ?? []));
  if (labels.size > 0)
    return labels.size === 1 && tests.every((test) => test.countLabel)
      ? [...labels][0]
      : "Varies by provider";
  if (!stated) return null;
  return stated.least === stated.most
    ? String(stated.least)
    : `${stated.least} to ${stated.most}`;
};

const numbers = (values: readonly (number | null)[]): number[] =>
  values.filter((value): value is number => value != null);

export const GroupedTestsTable: React.FC<GroupedTestsTableProps> = ({
  tests,
  title = "Tests by type",
  onFavorite,
  favoriteIds = [],
}) => {
  const [sortField, setSortField] = useState<GroupedSort>(DEFAULT_GROUPED_SORT);
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const { isSoldOut } = useSoldOutTests();
  // The rows of an open group are the only ones that show a review.
  const { reviewOf } = useReviewFacts(
    expandedGroups.size > 0 ? tests.map((test) => test.id) : [],
  );
  const tableId = useId();
  const { shown, showMore } = useShownTests(title);

  // Group tests by normalised name
  const groupedTests = useMemo((): TestGroup[] => {
    const groups = new Map<string, ProviderTestRow[]>();

    tests.forEach((test) => {
      // Create a normalised key for grouping similar tests
      const key = test.testName
        .toLowerCase()
        .replace(/\s+/g, " ")
        .replace(/[^\w\s]/g, "")
        .trim();

      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key)!.push(test);
    });

    // Convert to array with computed stats
    const groupArray: TestGroup[] = Array.from(groups.entries()).map(
      ([key, providers]) => {
        // A sold-out test sets no lowest price and comes last in its group.
        const onSale = providers.filter((test) => !isSoldOut(test.id));
        const prices = numbers(onSale.map(shownPrice));
        const wholePrices = numbers(onSale.map(wholePrice));
        const biomarkers = numbers(
          providers.map((p) => p.biomarkerCount || null),
        );
        const stated =
          biomarkers.length > 0
            ? {
                least: Math.min(...biomarkers),
                most: Math.max(...biomarkers),
              }
            : null;

        return {
          normalisedName: key,
          displayName: providers[0].testName,
          category: providers[0].category,
          providers: providers.sort(
            (a, b) =>
              Number(isSoldOut(a.id)) - Number(isSoldOut(b.id)) ||
              (shownPrice(a) ?? Infinity) - (shownPrice(b) ?? Infinity),
          ),
          lowestPrice: prices.length > 0 ? Math.min(...prices) : null,
          highestPrice: prices.length > 0 ? Math.max(...prices) : null,
          bestWholePrice:
            wholePrices.length > 0 ? Math.min(...wholePrices) : null,
          allSoldOut: onSale.length === 0,
          biomarkers: stated,
          measured: measuredByGroup(providers, stated),
          providerCount: new Set(providers.map((test) => test.provider)).size,
        };
      },
    );

    // Sort groups
    groupArray.sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case "name":
          comparison = a.displayName.localeCompare(b.displayName);
          break;
        case "lowestPrice":
          // A group with no price comes last in both directions.
          if (a.lowestPrice == null || b.lowestPrice == null)
            return (
              Number(a.lowestPrice == null) - Number(b.lowestPrice == null)
            );
          comparison = a.lowestPrice - b.lowestPrice;
          break;
        case "providers":
          comparison = a.providerCount - b.providerCount;
          break;
        case "biomarkers":
          if (!a.biomarkers || !b.biomarkers)
            return Number(!a.biomarkers) - Number(!b.biomarkers);
          comparison = a.biomarkers.most - b.biomarkers.most;
          break;
      }
      return sortDirection === "asc" ? comparison : -comparison;
    });

    return groupArray;
  }, [tests, sortField, sortDirection, isSoldOut]);

  const toggleSort = (field: GroupedSort) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection(field === "lowestPrice" ? "asc" : "desc");
    }
  };

  const toggleGroupExpansion = (key: string) => {
    setExpandedGroups((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(key)) {
        newSet.delete(key);
      } else {
        newSet.add(key);
      }
      return newSet;
    });
  };

  const expandAll = () => {
    setExpandedGroups(new Set(groupedTests.map((g) => g.normalisedName)));
  };

  const collapseAll = () => {
    setExpandedGroups(new Set());
  };

  const ariaSort = (field: GroupedSort) =>
    sortField !== field
      ? "none"
      : sortDirection === "asc"
        ? "ascending"
        : "descending";

  const SortIcon = ({ field }: { field: GroupedSort }) => {
    if (sortField !== field)
      return <ArrowUpDown className="h-3 w-3 ml-1 opacity-50" />;
    return (
      <ChevronDown
        className={cn(
          "h-3 w-3 ml-1 transition-transform",
          sortDirection === "asc" && "rotate-180",
        )}
      />
    );
  };

  if (tests.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <p>No tests found for comparison.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-semibold text-foreground">{title}</h2>
          <p className="text-sm text-muted-foreground">
            {groupedTests.length} test types • {tests.length} total options
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={expandAll}>
            Expand all
          </Button>
          <Button variant="outline" size="sm" onClick={collapseAll}>
            Collapse all
          </Button>
        </div>
      </div>

      {/* Grouped Table */}
      <div
        id={tableId}
        className="border border-border rounded-lg overflow-hidden bg-card"
      >
        <ScrollArea className="w-full">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="w-[40px]"></TableHead>
                <TableHead
                  className="min-w-[200px]"
                  aria-sort={ariaSort("name")}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    className="flex items-center font-semibold min-h-11 cursor-pointer"
                  >
                    {labelOf(GROUPED_SORTS, "name")}
                    <SortIcon field="name" />
                  </button>
                </TableHead>
                <TableHead aria-sort={ariaSort("providers")}>
                  <button
                    type="button"
                    onClick={() => toggleSort("providers")}
                    className="flex items-center min-h-11 cursor-pointer"
                  >
                    <Users className="h-4 w-4 mr-1" />
                    {labelOf(GROUPED_SORTS, "providers")}
                    <SortIcon field="providers" />
                  </button>
                </TableHead>
                <TableHead aria-sort={ariaSort("lowestPrice")}>
                  <button
                    type="button"
                    onClick={() => toggleSort("lowestPrice")}
                    className="flex items-center min-h-11 cursor-pointer"
                  >
                    {labelOf(GROUPED_SORTS, "lowestPrice")}
                    <SortIcon field="lowestPrice" />
                  </button>
                </TableHead>
                <TableHead aria-sort={ariaSort("biomarkers")}>
                  <button
                    type="button"
                    onClick={() => toggleSort("biomarkers")}
                    className="flex items-center min-h-11 cursor-pointer"
                  >
                    <Beaker className="h-4 w-4 mr-1" />
                    {labelOf(GROUPED_SORTS, "biomarkers")}
                    <SortIcon field="biomarkers" />
                  </button>
                </TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groupedTests.slice(0, shown).map((group) => {
                const isExpanded = expandedGroups.has(group.normalisedName);

                return (
                  <React.Fragment key={group.normalisedName}>
                    {/* Main Row */}
                    <TableRow
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() => toggleGroupExpansion(group.normalisedName)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleGroupExpansion(group.normalisedName);
                        }
                      }}
                      className={cn(
                        "cursor-pointer hover:bg-muted/30 transition-colors",
                        isExpanded && "bg-muted/20",
                      )}
                    >
                      <TableCell className="py-4">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        )}
                      </TableCell>

                      <TableCell className="font-medium">
                        <div>
                          <p className="font-semibold text-foreground">
                            {group.displayName}
                          </p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {countLabel(group.providers.length, "test")} from{" "}
                            {countLabel(group.providerCount, "provider")}
                          </p>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Badge variant="secondary" className="font-semibold">
                            {group.providerCount}
                          </Badge>
                          <span className="text-sm text-muted-foreground">
                            {group.providerCount === 1
                              ? "provider"
                              : "providers"}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-green-700 dark:text-green-400">
                            {group.allSoldOut
                              ? SOLD_OUT_LABEL
                              : group.lowestPrice == null
                                ? "Price not stated"
                                : `£${group.lowestPrice.toFixed(2)}`}
                          </span>
                          {group.highestPrice != null &&
                            group.lowestPrice !== group.highestPrice && (
                              <>
                                <span className="text-muted-foreground">-</span>
                                <span className="text-muted-foreground">
                                  £{group.highestPrice.toFixed(2)}
                                </span>
                              </>
                            )}
                        </div>
                        {group.lowestPrice != null && (
                          <span className="block text-xs text-muted-foreground">
                            Lowest is for:{" "}
                            {priceHeadline(group.providers[0]).label}
                          </span>
                        )}
                      </TableCell>

                      <TableCell>
                        <span
                          className={
                            group.measured
                              ? "font-medium"
                              : "text-muted-foreground"
                          }
                        >
                          {group.measured ?? "Not stated"}
                        </span>
                      </TableCell>

                      <TableCell>
                        {group.category && (
                          <Badge variant="outline" className="text-xs">
                            {group.category}
                          </Badge>
                        )}
                      </TableCell>

                      <TableCell className="text-right">
                        {/* The row is the control. This is its label, not a second button. */}
                        <span
                          className={cn(
                            buttonVariants({ size: "sm", variant: "outline" }),
                            "gap-1",
                          )}
                        >
                          Compare
                          <ChevronDown
                            aria-hidden="true"
                            className={cn(
                              "h-3 w-3 transition-transform",
                              isExpanded && "rotate-180",
                            )}
                          />
                        </span>
                      </TableCell>
                    </TableRow>

                    {/* Expanded Provider Rows */}
                    {isExpanded &&
                      group.providers.map((test) => {
                        const whole = wholePrice(test);
                        const review = clinicalReviewCell(reviewOf(test.id));
                        const soldOut = isSoldOut(test.id);
                        const providerName = getProviderName(test.provider);
                        const words = bookingWords(
                          {
                            is_addon: test.is_addon,
                            provider_id: test.provider,
                          },
                          {
                            providerName,
                            testName: test.testName,
                            standalone: {
                              text: "Order",
                              name: `Order ${test.testName} from ${providerName} (opens in a new tab)`,
                            },
                          },
                        );
                        const isCheapest =
                          !soldOut &&
                          whole != null &&
                          whole === group.bestWholePrice;
                        const isFavorite = favoriteIds.includes(test.id);

                        return (
                          <TableRow
                            key={test.id}
                            className="bg-muted/10 hover:bg-muted/20 border-l-4 border-l-primary/30"
                          >
                            <TableCell></TableCell>

                            <TableCell className="pl-8">
                              <div className="flex items-center gap-3">
                                <img
                                  width={160}
                                  height={64}
                                  src={getProviderLogo(test.provider)}
                                  alt=""
                                  className="h-6 w-auto object-contain"
                                  onError={(e) => {
                                    e.currentTarget.style.display = "none";
                                  }}
                                />
                                <span className="font-medium">
                                  {getProviderName(test.provider)}
                                </span>
                                {isCheapest && group.providers.length > 1 && (
                                  <Badge className="bg-green-600 text-xs py-0 h-5">
                                    Lowest price with collection
                                  </Badge>
                                )}
                              </div>
                            </TableCell>

                            <TableCell>
                              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                                {test.homeKitAvailable && (
                                  <span className="flex items-center gap-1">
                                    <Home
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    Home kit
                                  </span>
                                )}
                                {test.clinicVisitAvailable && (
                                  <span className="flex items-center gap-1">
                                    <Building2
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    Clinic visit
                                  </span>
                                )}
                                {review && (
                                  <span className="flex items-center gap-1">
                                    <Stethoscope
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    Clinical review: {review.label}
                                  </span>
                                )}
                              </div>
                            </TableCell>

                            <TableCell>
                              <RoutePrices test={test} />
                            </TableCell>

                            <TableCell>
                              {test.countLabel || test.biomarkerCount ? (
                                <span>
                                  {test.countLabel || test.biomarkerCount}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">
                                  Not stated
                                </span>
                              )}
                            </TableCell>

                            <TableCell>
                              {test.turnaround ? (
                                <span className="text-sm flex items-center gap-1">
                                  <Clock className="h-3 w-3 shrink-0" />
                                  {test.turnaround}
                                </span>
                              ) : (
                                <span className="text-sm text-muted-foreground">
                                  {TURNAROUND_NOT_STATED}
                                </span>
                              )}
                            </TableCell>

                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-2">
                                {onFavorite && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label={
                                      isFavorite
                                        ? "Remove from saved tests"
                                        : "Save this test"
                                    }
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onFavorite(test.id);
                                    }}
                                    className={cn(
                                      "h-8 w-8",
                                      isFavorite && "text-red-500",
                                    )}
                                  >
                                    <Heart
                                      className={cn(
                                        "h-4 w-4",
                                        isFavorite && "fill-current",
                                      )}
                                    />
                                  </Button>
                                )}

                                {soldOut ? (
                                  <SoldOutNotice />
                                ) : canBookDirect(
                                    test.url,
                                    test.urlVerified,
                                  ) ? (
                                  <>
                                    <Button
                                      size="sm"
                                      className={cn(
                                        "bg-primary hover:bg-primary/90 gap-1",
                                        words.isAddon &&
                                          "h-auto min-h-9 min-w-36 whitespace-normal py-2",
                                      )}
                                      onClick={(e) => e.stopPropagation()}
                                      asChild
                                    >
                                      <a
                                        href={test.url}
                                        target="_blank"
                                        rel={providerUrlRel(test.url)}
                                        data-affiliate-placement="comparison"
                                        data-affiliate-test-id={test.id}
                                        aria-label={words.name}
                                      >
                                        {words.text}
                                      </a>
                                    </Button>
                                    <AffiliateCommissionNote className="mt-1 max-w-[180px]" />
                                  </>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={(e) => e.stopPropagation()}
                                    asChild
                                  >
                                    <a
                                      href={getTestDetailUrl(
                                        test.provider,
                                        test.id,
                                      )}
                                    >
                                      View
                                    </a>
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
      </div>
      <ShowMoreTests
        shown={shown}
        total={groupedTests.length}
        controls={tableId}
        onMore={showMore}
        noun="test type"
      />
      {/* A row opens with a script, so without one no row leads anywhere. */}
      <TestLinksWithoutScript
        tests={tests.map((test) => ({
          id: test.id,
          providerId: test.provider,
          name: `${test.testName}, ${getProviderName(test.provider)}`,
        }))}
      />
    </div>
  );
};

// Memoise the whole table — large grid that re-renders unnecessarily when
// parent re-renders with the same props (filter chips, scroll state, etc).
