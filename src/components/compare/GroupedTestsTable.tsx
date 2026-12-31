import { TURNAROUND_NOT_STATED } from "@/lib/resolve-test-fields";
import { getTestDetailUrl } from "@/utils/providerRoutes";
import { externalLinkProps } from "@/utils/urlTracking";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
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
  Check,
  X as XIcon,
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
import { SoldOutNotice } from "@/components/tests/SoldOutNotice";
import { SOLD_OUT_LABEL } from "@/lib/stock";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import { ProviderTestRow } from "@/hooks/queries/useProvidersByTestType";
import { getProviderLogo, getProviderName } from "@/constants/providers";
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

type SortField = "name" | "lowestPrice" | "providers" | "biomarkers";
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
  avgBiomarkers: number;
}

/** The price each row shows: its cheapest collection route. */
const shownPrice = (test: ProviderTestRow): number | null =>
  priceHeadline(test).amount;

const numbers = (values: readonly (number | null)[]): number[] =>
  values.filter((value): value is number => value != null);

export const GroupedTestsTable: React.FC<GroupedTestsTableProps> = ({
  tests,
  title = "Tests by type",
  onFavorite,
  favoriteIds = [],
}) => {
  const [sortField, setSortField] = useState<SortField>("providers");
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
        const biomarkers = providers
          .map((p) => p.biomarkerCount || 0)
          .filter((b) => b > 0);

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
          avgBiomarkers:
            biomarkers.length > 0
              ? Math.round(
                  biomarkers.reduce((a, b) => a + b, 0) / biomarkers.length,
                )
              : 0,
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
          comparison =
            (a.lowestPrice ?? Infinity) - (b.lowestPrice ?? Infinity) || 0;
          break;
        case "providers":
          comparison = a.providers.length - b.providers.length;
          break;
        case "biomarkers":
          comparison = a.avgBiomarkers - b.avgBiomarkers;
          break;
      }
      return sortDirection === "asc" ? comparison : -comparison;
    });

    return groupArray;
  }, [tests, sortField, sortDirection, isSoldOut]);

  const toggleSort = (field: SortField) => {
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

  const SortIcon = ({ field }: { field: SortField }) => {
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
                  className="min-w-[200px] cursor-pointer hover:bg-muted/70 transition-colors"
                  onClick={() => toggleSort("name")}
                >
                  <span className="flex items-center font-semibold">
                    Test Type
                    <SortIcon field="name" />
                  </span>
                </TableHead>
                <TableHead
                  className="cursor-pointer hover:bg-muted/70 transition-colors"
                  onClick={() => toggleSort("providers")}
                >
                  <span className="flex items-center">
                    <Users className="h-4 w-4 mr-1" />
                    Providers
                    <SortIcon field="providers" />
                  </span>
                </TableHead>
                <TableHead
                  className="cursor-pointer hover:bg-muted/70 transition-colors"
                  onClick={() => toggleSort("lowestPrice")}
                >
                  <span className="flex items-center">
                    Price Range
                    <SortIcon field="lowestPrice" />
                  </span>
                </TableHead>
                <TableHead
                  className="cursor-pointer hover:bg-muted/70 transition-colors"
                  onClick={() => toggleSort("biomarkers")}
                >
                  <span className="flex items-center">
                    <Beaker className="h-4 w-4 mr-1" />
                    Biomarkers
                    <SortIcon field="biomarkers" />
                  </span>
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
                            Click to compare {group.providers.length} provider
                            {group.providers.length !== 1 ? "s" : ""}
                          </p>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Badge variant="secondary" className="font-semibold">
                            {group.providers.length}
                          </Badge>
                          <span className="text-sm text-muted-foreground">
                            {group.providers.length === 1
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
                        {group.avgBiomarkers > 0 ? (
                          <span className="font-medium">
                            {group.avgBiomarkers}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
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
                                <span className="flex items-center gap-1">
                                  <Home className="h-3 w-3" />
                                  {test.homeKitAvailable ? (
                                    <Check className="h-3 w-3 text-green-600" />
                                  ) : (
                                    <XIcon className="h-3 w-3 text-muted-foreground/50" />
                                  )}
                                </span>
                                <span className="flex items-center gap-1">
                                  <Building2 className="h-3 w-3" />
                                  {test.clinicVisitAvailable ? (
                                    <Check className="h-3 w-3 text-green-600" />
                                  ) : (
                                    <XIcon className="h-3 w-3 text-muted-foreground/50" />
                                  )}
                                </span>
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
                                <span className="text-muted-foreground">-</span>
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
                                      className="bg-primary hover:bg-primary/90 gap-1"
                                      onClick={(e) => e.stopPropagation()}
                                      asChild
                                    >
                                      <a
                                        href={test.url}
                                        {...externalLinkProps}
                                        data-affiliate-placement="comparison"
                                        data-affiliate-test-id={test.id}
                                      >
                                        Order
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
