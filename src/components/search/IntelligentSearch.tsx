import React, { useState, useEffect, useMemo } from "react";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { Search, TrendingUp, X } from "lucide-react";
import { useSearchParams } from "@/lib/router-compat";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useSearchTestsQuery } from "@/hooks/queries/useTestsQuery";
import { useActiveTestCount } from "@/hooks/queries/useActiveTestCount";
import {
  getSupportedProviderIds,
  normalizeProviderId,
} from "@/constants/providers";
import { UniversalTestCard } from "@/components/cards/UniversalTestCard";
import { fromSearchRow } from "@/lib/universalTestAdapter";
import { priceHeadline } from "@/lib/collection-routes";

const POPULAR_SEARCHES = [
  "Thyroid function",
  "Vitamin D",
  "Full blood count",
  "Hormone levels",
  "Cholesterol",
  "Diabetes screening",
  "Iron deficiency",
  "Liver function",
];

type SortKey = "relevance" | "price-low" | "price-high";

const IntelligentSearch = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";
  const [searchTerm, setSearchTerm] = useState(initialQ);
  const [activeQuery, setActiveQuery] = useState(initialQ);
  const [sortBy, setSortBy] = useState<SortKey>("relevance");
  const activeTestCount = useActiveTestCount();
  // Rounded down to the ten, or null while the live count is not known.
  const roundedTestCount = useMemo(
    () =>
      activeTestCount === null ? null : Math.floor(activeTestCount / 10) * 10,
    [activeTestCount],
  );
  const providerCount = useMemo(
    () =>
      new Set(getSupportedProviderIds().map((id) => normalizeProviderId(id)))
        .size,
    [],
  );

  // Sync URL ?q= into the active query (covers back/forward + header nav).
  useEffect(() => {
    const q = searchParams.get("q") ?? "";
    setSearchTerm(q);
    setActiveQuery(q);
  }, [searchParams]);

  const {
    data: rawResults = [],
    isFetching,
    isError,
    refetch,
  } = useSearchTestsQuery(activeQuery, {
    enabled: activeQuery.trim().length >= 2,
  });

  const results = useMemo(() => {
    const arr = rawResults.map(fromSearchRow);
    // By the price each card shows. A test with no price goes last.
    const shown = (test: (typeof arr)[number]) => priceHeadline(test).amount;
    if (sortBy === "price-low") {
      return arr.sort(
        (a, b) => (shown(a) ?? Infinity) - (shown(b) ?? Infinity),
      );
    }
    if (sortBy === "price-high") {
      return arr.sort(
        (a, b) => (shown(b) ?? -Infinity) - (shown(a) ?? -Infinity),
      );
    }
    return arr;
  }, [rawResults, sortBy]);

  const runSearch = (term: string) => {
    const next = term.trim();
    setActiveQuery(next);
    const params = new URLSearchParams(searchParams);
    if (next) params.set("q", next);
    else params.delete("q");
    setSearchParams(params, { replace: true });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(searchTerm);
  };

  const clearSearch = () => {
    setSearchTerm("");
    runSearch("");
  };

  const isLoading = isFetching && activeQuery.length >= 2;
  const hasQuery = activeQuery.trim().length >= 2;
  const hasResults = hasQuery && !isError && results.length > 0;
  // A search that could not run is not a search that found nothing.
  const failed = hasQuery && !isLoading && isError;
  const noResults = hasQuery && !isLoading && !isError && results.length === 0;

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="text-center mb-8">
        <h2 className="type-section-title mb-4 text-brand-navy">
          Find a health test to compare
        </h2>
        <p className="text-brand-navy">
          Search across{" "}
          {roundedTestCount === null ? "tests" : `${roundedTestCount}+ tests`}{" "}
          from {providerCount} UK providers by name, biomarker, condition or
          category.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="relative mb-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-navy" />
          <Input
            type="text"
            placeholder="Search for tests, biomarkers, symptoms or health concerns..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 pr-24 py-6 text-lg text-brand-navy bg-white placeholder:text-brand-navy focus:ring-2 focus:ring-primary focus:shadow-lg transition-all duration-200"
          />
          {searchTerm && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearSearch}
              className="absolute right-14 top-1/2 -translate-y-1/2"
              aria-label="Clear search"
            >
              <X className="h-5 w-5" />
            </Button>
          )}
          <Button
            type="submit"
            disabled={!searchTerm.trim() || isLoading}
            className="absolute right-2 top-1/2 -translate-y-1/2 bg-brand-pink hover:bg-brand-pink/90 text-white font-medium"
          >
            <Search className="h-4 w-4" />
          </Button>
        </div>
      </form>

      {!hasQuery && (
        <div className="mb-8 border-2 border-[hsl(var(--navy))] rounded-lg p-4">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp className="h-5 w-5 text-health-600" />
            <h2 className="text-lg font-semibold text-[#081129]">
              Popular searches
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {POPULAR_SEARCHES.map((s) => (
              <Badge
                key={s}
                variant="outline"
                className="px-3 py-2 cursor-pointer hover:bg-health-50 hover:border-health-200"
                onClick={() => {
                  setSearchTerm(s);
                  runSearch(s);
                }}
              >
                {s}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {isLoading && (
        <div className="text-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-health-600 mx-auto mb-4" />
          <p className="text-brand-navy">Searching across active tests…</p>
        </div>
      )}

      {hasResults && !isLoading && (
        <div>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-semibold">
              {results.length} {results.length === 1 ? "result" : "results"} for
              "{activeQuery}"
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-sm text-brand-navy">Sort by:</span>
              <select
                className="border rounded px-3 py-1 text-sm"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
              >
                <option value="relevance">Relevance</option>
                <option value="price-low">Price: low to high</option>
                <option value="price-high">Price: high to low</option>
              </select>
            </div>
          </div>

          <AffiliateCommissionNote className="mb-4" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
            {results.map((row) => (
              <UniversalTestCard key={row.id} test={row} />
            ))}
          </div>
        </div>
      )}

      {failed && (
        <div role="alert" className="text-center py-8">
          <h3 className="text-lg font-semibold mb-2 text-navy">
            We could not search our tests
          </h3>
          <p className="text-navy mb-4">
            Our copy of the listing did not answer. Try again in a moment.
          </p>
          <Button onClick={() => void refetch()}>Try again</Button>
        </div>
      )}

      {noResults && (
        <div className="text-center py-8">
          <Search className="h-12 w-12 text-navy mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2 text-navy">
            No matches found
          </h3>
          <p className="text-navy mb-4">
            Try a related term or one of these popular searches:
          </p>
          <div className="flex flex-wrap gap-2 justify-center">
            {POPULAR_SEARCHES.slice(0, 4).map((s) => (
              <Button
                key={s}
                size="sm"
                className="bg-[#22c0d4] text-white"
                onClick={() => {
                  setSearchTerm(s);
                  runSearch(s);
                }}
              >
                {s}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default IntelligentSearch;
