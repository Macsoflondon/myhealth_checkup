import { ReadFailed } from "@/components/common/ReadFailed";
import {
  providerListingLines,
  summariseProviderListing,
} from "@/services/provider-listing-facts";
import { countLabel } from "@/lib/count-label";
import { measuredLabel } from "@/lib/measured-label";
import {
  COLLECTION_NOT_STATED,
  TURNAROUND_NOT_STATED,
} from "@/lib/resolve-test-fields";
import { useState, useMemo, useEffect, useRef } from "react";
import QuizCTABanner from "@/components/sections/QuizCTABanner";
import { useQuery } from "@tanstack/react-query";
import { Helmet } from "react-helmet-async";
import { Link, useSearchParams } from "@/lib/router-compat";
import MainLayout from "@/layouts/MainLayout";
import PageHeading from "@/components/ui/page-heading";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { RoutePrices } from "@/components/compare/route-prices";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import { SoldOutNotice } from "@/components/tests/SoldOutNotice";
import {
  AccreditationChips,
  NoAccreditationShown,
} from "@/components/providers/AccreditationBadges";
import { wholePrice } from "@/lib/collection-routes";
import { priceRows, type ViewPricingFields } from "@/lib/viewPricing";
import {
  getAllProviders,
  getProviderLogo,
  getProviderName,
} from "@/constants/providers";
import {
  TestTube2,
  Clock,
  MapPin,
  Shield,
  X,
  BarChart3,
  List,
  Search,
} from "lucide-react";

interface ProviderTestRow {
  id: string;
  provider_id: string;
  test_name: string;
  price: number | null;
  category: string | null;
  biomarker_count: number | null;
  home_kit_available: boolean | null;
  clinic_visit_available: boolean | null;
  sample_type: string | null;
  collection_method: string | null;
  turnaround_days_text: string | null;
  turnaround_raw: string | null;
  location_options: unknown;
}

type ProviderTestData = ProviderTestRow & ViewPricingFields;

interface ComparisonGroupRow {
  provider_test_id: string;
  provider_id: string;
  test_name: string;
  category: string | null;
  group_key: string;
  group_provider_count: number;
}

interface ProviderStats {
  provider_id: string;
  test_count: number;
  categories: string[];
  /** Whole prices: each test with the cheapest route that takes the sample. */
  min_price: number | null;
  max_price: number | null;
  avg_price: number | null;
}

const VARIES = "Varies by test";

/**
 * What a provider's tests say about their result time: the one time they all
 * state, or that it varies. The most common time used to stand here as if it
 * were the provider's own.
 */
const sharedTurnaround = (rows: readonly ProviderTestRow[]): string => {
  const times = new Set(
    rows.flatMap(
      (row) =>
        (row.turnaround_days_text ?? "").trim() ||
        (row.turnaround_raw ?? "").trim() ||
        [],
    ),
  );
  if (times.size === 0) return TURNAROUND_NOT_STATED;
  const unstated = rows.some(
    (row) =>
      !(row.turnaround_days_text ?? "").trim() &&
      !(row.turnaround_raw ?? "").trim(),
  );
  return times.size === 1 && !unstated ? [...times][0] : VARIES;
};

/** Lowercase alphanumeric tokens, so "Vitamin D (25-OH)" matches "vitamin d". */
const searchTokens = (value: string): string[] =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

/**
 * Every token in the search term must start a word in the candidate names, so a
 * short token like the "d" of "vitamin d" cannot match the "d" inside "blood".
 */
const matchesSearch = (names: string[], tokens: string[]): boolean => {
  if (tokens.length === 0) return true;
  const haystack = ` ${names.map((n) => searchTokens(n).join(" ")).join(" ")} `;
  return tokens.every((token) => haystack.includes(` ${token}`));
};

export default function ProviderComparisonPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  // The `search` query param (used by goal/symptom "Compare prices" deep links)
  // seeds the same filter the on-page search input drives.
  const [searchTerm, setSearchTerm] = useState<string>(
    () => searchParams.get("search") ?? "",
  );
  const [selectedProviders, setSelectedProviders] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<string>(() =>
    (searchParams.get("search") ?? "").trim() ? "tests" : "overview",
  );
  const autoSelectedRef = useRef(false);

  const searchTermTokens = useMemo(
    () => searchTokens(searchTerm),
    [searchTerm],
  );

  const updateSearchTerm = (value: string) => {
    setSearchTerm(value);
    setSearchParams(
      (prev: URLSearchParams) => {
        const next = new URLSearchParams(prev);
        if (value.trim()) next.set("search", value);
        else next.delete("search");
        return next;
      },
      { replace: true },
    );
  };

  const providers = getAllProviders();
  const { isSoldOut } = useSoldOutTests();

  // Fetch all standalone (non add-on) provider tests
  const {
    data: allTests,
    isLoading,
    isError: testsFailed,
    isFetching: readingTests,
    refetch: readTests,
  } = useQuery({
    queryKey: ["provider-comparison-tests"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("provider_tests")
        .select(
          "id, provider_id, test_name, price, category, biomarker_count, home_kit_available, clinic_visit_available, sample_type, collection_method, turnaround_days_text, turnaround_raw, location_options",
        )
        .eq("is_active", true)
        .or("is_addon.is.null,is_addon.eq.false")
        .order("test_name");

      if (error) throw error;
      return priceRows((data ?? []) as ProviderTestRow[]);
    },
  });

  // Cross-provider comparable groups, computed in the database
  const {
    data: comparisonGroups,
    isError: groupsFailed,
    isFetching: readingGroups,
    refetch: readGroups,
  } = useQuery({
    queryKey: ["comparison-test-groups"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("comparison_test_groups")
        .select(
          "provider_test_id, provider_id, test_name, category, group_key, group_provider_count",
        )
        .gte("group_provider_count", 2);

      if (error) throw error;
      return (data ?? []).filter(
        (row): row is ComparisonGroupRow =>
          Boolean(row.provider_test_id) &&
          Boolean(row.provider_id) &&
          Boolean(row.group_key),
      );
    },
  });

  // A read that failed is not a provider without tests.
  const readFailed =
    (testsFailed && !allTests) || (groupsFailed && !comparisonGroups);
  const readAgain = () => {
    if (testsFailed) void readTests();
    if (groupsFailed) void readGroups();
  };

  const testsById = useMemo(() => {
    const map = new Map<string, ProviderTestData>();
    (allTests ?? []).forEach((test) => map.set(test.id, test));
    return map;
  }, [allTests]);

  // Calculate stats per provider
  const providerStats = useMemo(() => {
    if (!allTests) return {};

    const stats: Record<string, ProviderStats> = {};

    allTests.forEach((test) => {
      if (!stats[test.provider_id]) {
        stats[test.provider_id] = {
          provider_id: test.provider_id,
          test_count: 0,
          categories: [],
          min_price: null,
          max_price: null,
          avg_price: null,
        };
      }

      const s = stats[test.provider_id];
      s.test_count++;

      if (test.category && !s.categories.includes(test.category)) {
        s.categories.push(test.category);
      }

      // A sold-out test counts as listed and sets no price: nobody can pay
      // it today.
      const price = isSoldOut(test.id) ? null : wholePrice(test);
      if (price !== null) {
        s.min_price = Math.min(s.min_price ?? price, price);
        s.max_price = Math.max(s.max_price ?? price, price);
      }
    });

    // Calculate averages
    Object.keys(stats).forEach((providerId) => {
      const prices = allTests
        .filter((t) => t.provider_id === providerId && !isSoldOut(t.id))
        .flatMap((t) => wholePrice(t) ?? []);
      if (prices.length > 0) {
        const total = prices.reduce((sum, price) => sum + price, 0);
        stats[providerId].avg_price = total / prices.length;
      }
    });

    return stats;
  }, [allTests, isSoldOut]);

  const providerFacts = useMemo(() => {
    const facts: Record<string, { turnaround: string; collection: string[] }> =
      {};
    providers.forEach((provider) => {
      const rows = (allTests ?? []).filter(
        (t) => t.provider_id === provider.id,
      );
      facts[provider.id] = {
        turnaround: sharedTurnaround(rows),
        collection:
          providerListingLines(summariseProviderListing(rows))?.collection ??
          [],
      };
    });
    return facts;
  }, [allTests, providers]);

  // Get unique categories
  const categories = useMemo(() => {
    if (!allTests) return [];
    return [
      ...new Set(allTests.map((t) => t.category).filter(Boolean)),
    ] as string[];
  }, [allTests]);

  /**
   * Build side-by-side rows from the database-side grouping, keeping only groups
   * where at least two of the selected providers offer a comparable test.
   */
  const groupedTests = useMemo(() => {
    if (!comparisonGroups || selectedProviders.length < 2) return [];

    const groups = new Map<
      string,
      {
        label: string;
        names: string[];
        byProvider: Record<string, ProviderTestData[]>;
      }
    >();

    comparisonGroups.forEach((row) => {
      if (!selectedProviders.includes(row.provider_id)) return;
      const test = testsById.get(row.provider_test_id);
      if (!test) return;
      if (categoryFilter !== "all" && test.category !== categoryFilter) return;

      const existing = groups.get(row.group_key) ?? {
        label: row.test_name,
        names: [] as string[],
        byProvider: {} as Record<string, ProviderTestData[]>,
      };
      // Prefer the shortest name in the group as the display label
      if (row.test_name.length < existing.label.length)
        existing.label = row.test_name;
      existing.names.push(row.test_name);
      // A provider can sell two tests of one kind: both are shown.
      (existing.byProvider[row.provider_id] ??= []).push(test);
      groups.set(row.group_key, existing);
    });

    const comparable = [...groups.entries()]
      .filter(([, group]) => Object.keys(group.byProvider).length >= 2)
      .sort(([, a], [, b]) => a.label.localeCompare(b.label));

    if (searchTermTokens.length === 0) return comparable;

    const matched = comparable.filter(([, group]) =>
      matchesSearch(group.names, searchTermTokens),
    );
    // No match for the search term: show the full comparable list rather than an empty page.
    return matched.length > 0 ? matched : comparable;
  }, [
    comparisonGroups,
    testsById,
    selectedProviders,
    categoryFilter,
    searchTermTokens,
  ]);

  /** True when a search term is active but matched nothing, so the list is unfiltered. */
  const searchFellBack = useMemo(() => {
    if (searchTermTokens.length === 0 || groupedTests.length === 0)
      return false;
    return !groupedTests.some(([, group]) =>
      matchesSearch(group.names, searchTermTokens),
    );
  }, [groupedTests, searchTermTokens]);

  /**
   * Arriving from a goal/symptom deep link there are no providers selected yet, so
   * the comparison would render nothing. Pick the providers that actually offer the
   * searched-for test (up to the 4-provider maximum), once, on first data load.
   */
  useEffect(() => {
    if (autoSelectedRef.current) return;
    if (!comparisonGroups || searchTermTokens.length === 0) return;
    if (selectedProviders.length > 0) return;

    const byGroup = new Map<string, ComparisonGroupRow[]>();
    comparisonGroups.forEach((row) => {
      byGroup.set(row.group_key, [...(byGroup.get(row.group_key) ?? []), row]);
    });

    const tally = new Map<string, number>();
    byGroup.forEach((rows) => {
      if (
        !matchesSearch(
          rows.map((r) => r.test_name),
          searchTermTokens,
        )
      )
        return;
      const providerIds = new Set(rows.map((r) => r.provider_id));
      if (providerIds.size < 2) return;
      providerIds.forEach((id) => tally.set(id, (tally.get(id) ?? 0) + 1));
    });

    autoSelectedRef.current = true;
    if (tally.size < 2) return;

    const known = new Set(providers.map((p) => p.id));
    const ranked = [...tally.entries()]
      .filter(([id]) => known.has(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([id]) => id);

    if (ranked.length >= 2) setSelectedProviders(ranked);
  }, [comparisonGroups, searchTermTokens, selectedProviders.length, providers]);

  const toggleProvider = (providerId: string) => {
    setSelectedProviders((prev) => {
      if (prev.includes(providerId)) {
        return prev.filter((id) => id !== providerId);
      }
      if (prev.length >= 4) {
        return prev;
      }
      return [...prev, providerId];
    });
  };

  const formatPrice = (price: number | null) => {
    if (price === null) return "N/A";
    return `£${price.toFixed(2)}`;
  };

  return (
    <MainLayout>
      <Helmet></Helmet>

      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-8">
          <PageHeading
            title="Compare providers"
            accent="Side-by-Side Analysis"
          />
          <p className="mt-4 text-lg text-muted-foreground max-w-2xl mx-auto">
            Select 2-4 providers to compare their test offerings, prices, and
            capabilities
          </p>
        </div>

        {/* Provider Selection */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />
              Select Providers to Compare (2-4)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {providers.map((provider) => {
                const isSelected = selectedProviders.includes(provider.id);
                const stats = providerStats[provider.id];

                return (
                  <div
                    key={provider.id}
                    onClick={() => toggleProvider(provider.id)}
                    className={`
                      relative p-4 rounded-lg border-2 cursor-pointer transition-all
                      ${
                        isSelected
                          ? "border-primary bg-primary/5 shadow-md"
                          : "border-border hover:border-primary/50 hover:bg-muted/50"
                      }
                      ${selectedProviders.length >= 4 && !isSelected ? "opacity-50 cursor-not-allowed" : ""}
                    `}
                  >
                    <div className="flex items-start gap-3">
                      <Checkbox
                        checked={isSelected}
                        aria-label={`Compare ${provider.name}`}
                        className="mt-1"
                      />
                      <div className="flex-1 min-w-0">
                        <img
                          width={160}
                          height={64}
                          src={provider.logo}
                          alt={provider.name}
                          className="h-8 w-auto object-contain mb-2"
                        />
                        <p className="font-medium text-sm truncate">
                          {provider.name}
                        </p>
                        {isLoading ? (
                          <Skeleton className="h-4 w-16 mt-1" />
                        ) : allTests === undefined ? null : (
                          <p className="text-xs text-muted-foreground">
                            {stats
                              ? countLabel(stats.test_count, "test")
                              : "No tests listed"}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {readFailed ? (
          <ReadFailed
            message="We could not load the providers' tests just now."
            busy={readingTests || readingGroups}
            onRetry={readAgain}
          />
        ) : selectedProviders.length >= 2 ? (
          <>
            {/* Tabs for Overview vs Test Comparison */}
            <Tabs
              value={activeTab}
              onValueChange={setActiveTab}
              className="mb-8"
            >
              <TabsList className="grid w-full max-w-md mx-auto grid-cols-2">
                <TabsTrigger
                  value="overview"
                  className="flex items-center gap-2"
                >
                  <BarChart3 className="h-4 w-4" />
                  Overview
                </TabsTrigger>
                <TabsTrigger value="tests" className="flex items-center gap-2">
                  <List className="h-4 w-4" />
                  Compare tests
                </TabsTrigger>
              </TabsList>

              {/* Overview Tab */}
              <TabsContent value="overview" className="mt-6">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left p-4 font-semibold text-muted-foreground">
                          Feature
                        </th>
                        {selectedProviders.map((providerId) => (
                          <th
                            key={providerId}
                            className="p-4 text-center min-w-[180px]"
                          >
                            <div className="flex flex-col items-center gap-2">
                              <img
                                width={160}
                                height={64}
                                src={getProviderLogo(providerId)}
                                alt={getProviderName(providerId)}
                                className="h-10 w-auto object-contain"
                              />
                              <span className="font-semibold">
                                {getProviderName(providerId)}
                              </span>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {/* Tests Available */}
                      <tr className="border-b bg-muted/30">
                        <td className="p-4 font-medium">
                          <div className="flex items-center gap-2">
                            <TestTube2 className="h-4 w-4 text-primary" />
                            Tests Available
                          </div>
                        </td>
                        {selectedProviders.map((providerId) => (
                          <td key={providerId} className="p-4 text-center">
                            <span className="text-2xl font-bold text-primary">
                              {providerStats[providerId]?.test_count || 0}
                            </span>
                          </td>
                        ))}
                      </tr>

                      {/* Categories */}
                      <tr className="border-b">
                        <td className="p-4 font-medium">Categories Covered</td>
                        {selectedProviders.map((providerId) => (
                          <td key={providerId} className="p-4 text-center">
                            <span className="text-lg font-semibold">
                              {providerStats[providerId]?.categories.length ||
                                0}
                            </span>
                          </td>
                        ))}
                      </tr>

                      {/* Price Range */}
                      <tr className="border-b bg-muted/30">
                        <td className="p-4 font-medium">
                          Price range
                          <span className="block text-xs font-normal text-muted-foreground">
                            Each test with the cheapest home kit, clinic visit
                            or nurse visit its provider sells
                          </span>
                        </td>
                        {selectedProviders.map((providerId) => {
                          const stats = providerStats[providerId];
                          return (
                            <td key={providerId} className="p-4 text-center">
                              {stats && stats.min_price !== null ? (
                                <span className="text-sm">
                                  {formatPrice(stats.min_price)} -{" "}
                                  {formatPrice(stats.max_price)}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">
                                  N/A
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>

                      {/* Average Price */}
                      <tr className="border-b">
                        <td className="p-4 font-medium">
                          Average price
                          <span className="block text-xs font-normal text-muted-foreground">
                            Worked out from the same prices
                          </span>
                        </td>
                        {selectedProviders.map((providerId) => (
                          <td key={providerId} className="p-4 text-center">
                            <span className="font-semibold text-primary">
                              {formatPrice(
                                providerStats[providerId]?.avg_price || null,
                              )}
                            </span>
                          </td>
                        ))}
                      </tr>

                      {/* Turnaround Time */}
                      <tr className="border-b bg-muted/30">
                        <td className="p-4 font-medium">
                          <div className="flex items-center gap-2">
                            <Clock className="h-4 w-4 text-primary" />
                            Result times
                          </div>
                        </td>
                        {selectedProviders.map((providerId) => (
                          <td key={providerId} className="p-4 text-center">
                            <span className="text-sm">
                              {providerFacts[providerId]?.turnaround ??
                                TURNAROUND_NOT_STATED}
                            </span>
                          </td>
                        ))}
                      </tr>

                      {/* Collection Method */}
                      <tr className="border-b">
                        <td className="p-4 font-medium">
                          <div className="flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-primary" />
                            Where you give a sample
                          </div>
                        </td>
                        {selectedProviders.map((providerId) => (
                          <td key={providerId} className="p-4 text-center">
                            <span className="text-sm">
                              {providerFacts[providerId]?.collection.length
                                ? providerFacts[providerId].collection.map(
                                    (line) => (
                                      <span key={line} className="block">
                                        {line}
                                      </span>
                                    ),
                                  )
                                : COLLECTION_NOT_STATED}
                            </span>
                          </td>
                        ))}
                      </tr>

                      {/* From the accreditation record, never from the
                          tests or a typed list. */}
                      <tr className="border-b bg-muted/30">
                        <td className="p-4 font-medium">
                          <div className="flex items-center gap-2">
                            <Shield className="h-4 w-4 text-primary" />
                            Accreditation and registration
                          </div>
                        </td>
                        {selectedProviders.map((providerId) => (
                          <td key={providerId} className="p-4 text-center">
                            <div className="flex flex-wrap gap-x-3 gap-y-1 justify-center text-xs">
                              <AccreditationChips
                                providerId={providerId}
                                fallback={<NoAccreditationShown />}
                              />
                            </div>
                          </td>
                        ))}
                      </tr>

                      {/* View catalog */}
                      <tr>
                        <td className="p-4 font-medium">Browse tests</td>
                        {selectedProviders.map((providerId) => (
                          <td key={providerId} className="p-4 text-center">
                            <Button asChild size="sm">
                              <Link to={`/provider/${providerId}`}>
                                View tests
                              </Link>
                            </Button>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </TabsContent>

              {/* Test-by-Test Tab */}
              <TabsContent value="tests" className="mt-6">
                {/* Search + Category Filter */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-2">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      type="search"
                      value={searchTerm}
                      onChange={(event) => updateSearchTerm(event.target.value)}
                      placeholder="Search tests, e.g. vitamin D"
                      aria-label="Search tests to compare"
                      className="pl-9"
                    />
                  </div>
                  <span className="font-medium text-sm">
                    Filter by category:
                  </span>
                  <Select
                    value={categoryFilter}
                    onValueChange={setCategoryFilter}
                  >
                    <SelectTrigger className="w-[200px]">
                      <SelectValue placeholder="All categories" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All categories</SelectItem>
                      {categories.map((cat) => (
                        <SelectItem
                          key={cat}
                          value={cat}
                          className="capitalize"
                        >
                          {cat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {searchFellBack ? (
                  <p className="text-sm text-muted-foreground mb-6">
                    No comparable tests matched &ldquo;
                    {/* The visitor's own words: never sent for translation. */}
                    <span data-no-translate="true">{searchTerm.trim()}</span>
                    &rdquo;, so all comparable tests are shown.
                  </p>
                ) : (
                  <div className="mb-6" />
                )}

                {groupedTests.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-b bg-muted/50">
                          <th className="text-left p-4 font-semibold">
                            Test Name
                          </th>
                          {selectedProviders.map((providerId) => (
                            <th
                              key={providerId}
                              className="p-4 text-center min-w-[160px]"
                            >
                              <img
                                width={160}
                                height={64}
                                src={getProviderLogo(providerId)}
                                alt={getProviderName(providerId)}
                                className="h-8 w-auto object-contain mx-auto"
                              />
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {groupedTests.map(([groupKey, group], index) => (
                          <tr
                            key={groupKey}
                            className={index % 2 === 0 ? "bg-muted/20" : ""}
                          >
                            <td className="p-4">
                              <span className="font-medium">{group.label}</span>
                            </td>
                            {selectedProviders.map((providerId) => {
                              const tests = group.byProvider[providerId] ?? [];
                              return (
                                <td
                                  key={providerId}
                                  className="p-4 text-center"
                                >
                                  {tests.length > 0 ? (
                                    <div className="space-y-4">
                                      {tests.map((test) => (
                                        <div
                                          key={test.id}
                                          className="space-y-1"
                                        >
                                          {tests.length > 1 && (
                                            <div className="text-sm font-medium">
                                              {test.test_name}
                                            </div>
                                          )}
                                          <RoutePrices
                                            test={test}
                                            priceClassName="text-primary"
                                          />
                                          <div className="text-xs text-muted-foreground">
                                            {measuredLabel(test) ??
                                              "Biomarkers not stated"}
                                          </div>
                                          {isSoldOut(test.id) && (
                                            <SoldOutNotice />
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-center">
                                      <X className="h-5 w-5 text-muted-foreground" />
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-center py-12 bg-muted/30 rounded-lg">
                    <TestTube2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <h3 className="text-lg font-semibold mb-2">
                      No matching tests found
                    </h3>
                    <p className="text-muted-foreground">
                      {categoryFilter !== "all"
                        ? "Try selecting a different category or 'All categories'"
                        : "These providers don't have overlapping tests to compare"}
                    </p>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </>
        ) : (
          <Card className="text-center py-12">
            <CardContent>
              <Shield className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-xl font-semibold mb-2">
                Select at least 2 providers
              </h3>
              <p className="text-muted-foreground max-w-md mx-auto">
                Choose 2-4 providers from the list above to see a detailed
                side-by-side comparison of their test offerings, prices, and
                features.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Back Link */}
        <div className="mt-8 text-center">
          <Button asChild variant="outline">
            <Link to="/trusted-providers">← Back to all providers</Link>
          </Button>
        </div>
      </div>
      <section className="bg-white py-12 px-4 sm:px-6">
        <div className="max-w-[1280px] mx-auto">
          <QuizCTABanner />
        </div>
      </section>
    </MainLayout>
  );
}
