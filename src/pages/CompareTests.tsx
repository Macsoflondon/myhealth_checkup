import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useSearchParams, useNavigate, Link } from "@/lib/router-compat";
import { normalizeProviderId, PROVIDER_NAMES } from "@/constants/providers";
import { compareResultsPath } from "@/lib/compareUrl";
import { useCompareItems } from "@/stores/compareStore";
import MainLayout from "@/layouts/MainLayout";

import { UnifiedTestCard } from "@/components/cards/UnifiedTestCard";
import type { CompareTestData } from "@/services/CompareService";
import { SearchResultGroups } from "@/components/search/SearchResultGroups";
import { ReadFailed } from "@/components/common/ReadFailed";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import {
  useCompareTestsData,
  type CompareFilters,
  defaultFilters,
} from "@/hooks/queries/useCompareTestsData";
import { useRecommendedTests } from "@/hooks/queries/useRecommendedTests";
import { useTestDetailsByIds } from "@/hooks/queries/useTestDetailsByIds";
import { normalizeBiomarkers } from "@/utils/normalize-biomarkers";
import { getCategoryPinColor } from "@/data/categoryColors";
import { getBranding } from "@/data/providerBranding";
import { StandardPageHero } from "@/components/layout/StandardPageHero";
import CategoryPageBottom from "@/components/sections/CategoryPageBottom";
import { getCompareHeader } from "@/data/compareCategoryBenefits";
import { Scale, Shield, Clock, Search } from "lucide-react";

const COMPARE_BENEFITS = [
  {
    icon: Scale,
    title: "Like-for-like comparison",
    description: "Price, biomarker coverage and sample method side by side",
  },
  {
    icon: Shield,
    title: "Accreditation from the registers",
    description:
      "A UKAS or CQC badge shows only where we hold the register reference",
  },
  {
    icon: Clock,
    title: "Clear turnaround",
    description: "Typical result times shown on every listing",
  },
] as const;

const resolveCategoryColor = (test: CompareTestData): string => {
  const cat = test.category || "";
  const pin = getCategoryPinColor(cat.toLowerCase().replace(/\s+/g, "-"));
  if (pin && pin !== "#e70d69") return pin;
  const brand = getBranding(test.provider);
  if (brand?.primary) return brand.primary;
  return "#e70d69";
};

const PAGE_SIZE = 24;
/** How long the typing must stop before a search is sent. */
const SEARCH_DELAY_MS = 300;

const CompareTests = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  // The address alone says what is listed, so the back button, a menu link
  // and a shared link all show what they name. Kept in state, a category
  // stayed on the page after a link to the whole list was followed.
  const queryCategory = searchParams.get("category") || "";
  // Goal and symptom pages link here with ?search=, the biomarker library
  // with ?provider=<provider_id>.
  const querySearch = searchParams.get("search") || "";
  const queryProvider =
    normalizeProviderId(searchParams.get("provider") ?? "") || "all";
  const filters = useMemo<CompareFilters>(
    () => ({
      ...defaultFilters,
      selectedCategory: queryCategory,
      searchQuery: querySearch,
      selectedProvider: queryProvider,
    }),
    [queryCategory, querySearch, queryProvider],
  );

  const navigate = useNavigate();

  const selectedTests = useCompareItems();

  const { tests, isLoading, isError, isFetching, refetch } =
    useCompareTestsData(filters);

  const effectiveCategory = queryCategory || "general-health";
  const recommended = useRecommendedTests(effectiveCategory, 8);
  const recommendedTests = recommended.data ?? [];
  const isLoadingRecommended = recommended.isLoading;

  useEffect(() => {
    if (searchParams.get("openCompare") === "1") {
      const next = new URLSearchParams(searchParams);
      next.delete("openCompare");
      setSearchParams(next, { replace: true });
      if (selectedTests.length >= 2)
        navigate(compareResultsPath(selectedTests.map((t) => t.id)));
    }
  }, [searchParams, selectedTests, setSearchParams, navigate]);

  const isSelected = useCallback(
    (id: string) => selectedTests.some((t) => t.id === id),
    [selectedTests],
  );

  const hasSearch = filters.searchQuery.trim().length > 0;

  // What the box holds. The tests are read once the typing stops, not for
  // every letter: each search is four or more reads.
  const [searchText, setSearchText] = useState(filters.searchQuery);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(searchTimer.current), []);

  // The last search this box sent. Any other ?search= came from a link or
  // the back button, and the box then shows that one.
  const sentSearch = useRef(querySearch);
  useEffect(() => {
    if (querySearch === sentSearch.current) return;
    sentSearch.current = querySearch;
    clearTimeout(searchTimer.current);
    setSearchText(querySearch);
  }, [querySearch]);

  const applySearch = useCallback(
    (value: string) => {
      const search = value.trim() ? value : "";
      sentSearch.current = search;
      setSearchParams(
        (prev: URLSearchParams) => {
          const next = new URLSearchParams(prev);
          if (search) next.set("search", search);
          else next.delete("search");
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const updateSearchText = useCallback(
    (value: string) => {
      setSearchText(value);
      clearTimeout(searchTimer.current);
      searchTimer.current = setTimeout(
        () => applySearch(value),
        SEARCH_DELAY_MS,
      );
    },
    [applySearch],
  );
  // A category page browses the full category; the bare /compare hub shows a curated row.
  const isCategoryView = queryCategory !== "";
  // Or one provider's tests: a member's saved provider links here. Until
  // 01/01/2027 the address was ignored and eight tests of any provider shown.
  const isList = isCategoryView || hasSearch || queryProvider !== "all";

  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filters]);

  // A search that matches nothing falls back to the unfiltered list rather than
  // stranding the user on an empty page.
  const searchFellBack =
    hasSearch && !isLoading && !isError && tests.length === 0;
  const displayTests: CompareTestData[] = searchFellBack
    ? recommendedTests
    : isList
      ? tests
      : recommendedTests.slice(0, 8);
  const showLoading = searchFellBack
    ? isLoadingRecommended
    : isList
      ? isLoading
      : isLoadingRecommended;

  // The read behind the tests on screen: this page's own, or the short list.
  const shownRead =
    !searchFellBack && isList
      ? { failed: isError, busy: isFetching, retry: refetch }
      : {
          failed: recommended.isError,
          busy: recommended.isFetching,
          retry: recommended.refetch,
        };
  const readFailed = shownRead.failed && displayTests.length === 0;

  const details = useTestDetailsByIds(
    displayTests.slice(0, visibleCount).map((test) => test.id),
  );

  const renderCard = (test: CompareTestData) => {
    const detail = details[test.id];
    const description = detail
      ? detail.description
      : test.description || undefined;
    const biomarkers = detail
      ? normalizeBiomarkers(detail.biomarkersList)
      : (test.biomarkersList ?? []);
    const selected = isSelected(test.id);
    return (
      <div key={test.id} className="w-full">
        <UnifiedTestCard
          imageSizes="(min-width: 1280px) 187px, (min-width: 1024px) calc((100vw - 136px) / 3 - 58px), (min-width: 640px) calc((100vw - 68px) / 2 - 58px), calc(100vw - 90px)"
          category={test.category || null}
          categoryColor={resolveCategoryColor(test)}
          name={test.name}
          description={description}
          biomarkers={test.biomarkerCount || null}
          results={test.features?.turnaround || null}
          collection={test.features?.collection || null}
          price={test.price}
          routes={test.collection_routes}
          provider={test.provider}
          url={test.url}
          ctaLabel={selected ? "Selected ✓" : "View details"}
          compareSelected={selected}
          testDetails={{
            id: test.id,
            provider_id: test.providerId ?? normalizeProviderId(test.provider),
            test_name: test.name,
            description: description ?? null,
            price: test.price ?? null,
            collection_routes: test.collection_routes,
            is_addon: test.is_addon,
            category: test.category ?? null,
            sample_type: test.features?.collection ?? null,
            biomarker_count: test.biomarkerCount ?? null,
            count_label: test.countLabel ?? null,
            url: test.url ?? null,
            url_verified: test.url_verified ?? null,
            image_url: test.image_is_stock ? null : test.image_url,
            biomarkers_list: biomarkers.map((value) => ({
              value,
            })),
            turnaround_days_text: test.features?.turnaround ?? null,
          }}
        />
      </div>
    );
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col">
        <MainLayout mainClassName="flex-1 bg-white">
          {/* CATEGORY HEADER — unified hero (title + 3 benefits + divider) */}
          {(() => {
            const header = getCompareHeader(effectiveCategory);
            return (
              <StandardPageHero
                title={isCategoryView ? header.title : "Compare blood tests"}
                strapline="Compare private blood tests across UK providers by price, biomarkers included, sample method and typical turnaround."
              />
            );
          })()}

          {/* ENTRY POINTS — goal and symptom comparison hubs (hub view only) */}
          {!isCategoryView && (
            <section className="bg-white px-4 sm:px-6 lg:px-12 xl:px-16 pt-12 sm:pt-16">
              <div className="max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                <Link
                  to="/compare/goals"
                  className="group block rounded-2xl border border-[#081129]/10 bg-white shadow-[0_2px_12px_rgba(8,17,41,0.06)] p-5 sm:p-6 transition-all hover:-translate-y-0.5 hover:border-[#22c0d4]/60 hover:shadow-[0_8px_24px_rgba(8,17,41,0.10)]"
                >
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#22c0d4]">
                    Start with an outcome
                  </span>
                  <h2 className="font-heading text-lg sm:text-xl font-bold text-[#081129] mt-2">
                    Compare by goal
                  </h2>
                  <p className="text-sm sm:text-base text-[#081129]/80 mt-1.5">
                    Pick longevity, performance, weight loss, prevention or
                    another goal, and see the tests linked to it.
                  </p>
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#22c0d4] group-hover:text-[#e70d69] transition-colors mt-3">
                    Browse goals{" "}
                    <span
                      aria-hidden="true"
                      className="transition-transform group-hover:translate-x-0.5"
                    >
                      →
                    </span>
                  </span>
                </Link>

                <Link
                  to="/compare/symptoms"
                  className="group block rounded-2xl border border-[#081129]/10 bg-white shadow-[0_2px_12px_rgba(8,17,41,0.06)] p-5 sm:p-6 transition-all hover:-translate-y-0.5 hover:border-[#e70d69]/60 hover:shadow-[0_8px_24px_rgba(8,17,41,0.10)]"
                >
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#e70d69]">
                    Start with how you feel
                  </span>
                  <h2 className="font-heading text-lg sm:text-xl font-bold text-[#081129] mt-2">
                    Compare by symptom
                  </h2>
                  <p className="text-sm sm:text-base text-[#081129]/80 mt-1.5">
                    Pick tiredness, low mood, weight change or another symptom,
                    and compare the tests listed for it.
                  </p>
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#e70d69] group-hover:text-[#22c0d4] transition-colors mt-3">
                    Browse symptoms{" "}
                    <span
                      aria-hidden="true"
                      className="transition-transform group-hover:translate-x-0.5"
                    >
                      →
                    </span>
                  </span>
                </Link>
              </div>
            </section>
          )}

          {/* Category browse grid / search results */}
          <section className="bg-white py-10 sm:py-14 px-4 sm:px-6 lg:px-12 xl:px-16">
            <div className="max-w-6xl mx-auto">
              {/* Toolbar — live count and search */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6 sm:mb-8">
                <p className="text-sm text-[#081129]/80">
                  {readFailed
                    ? null
                    : showLoading
                      ? "Loading tests…"
                      : `${displayTests.length} test${displayTests.length === 1 ? "" : "s"} ${
                          isCategoryView && !hasSearch
                            ? "in this category"
                            : Object.hasOwn(PROVIDER_NAMES, queryProvider)
                              ? `from ${PROVIDER_NAMES[queryProvider]}`
                              : "shown"
                        }`}
                </p>
                <div className="relative w-full sm:w-72">
                  <Search
                    className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#081129]/50"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchText}
                    onChange={(e) => updateSearchText(e.target.value)}
                    placeholder="Search tests or providers"
                    aria-label="Search tests"
                    className="min-h-11 w-full rounded-full border border-[#081129]/15 bg-white py-2.5 pl-9 pr-4 text-sm text-[#081129] placeholder:text-[#081129]/50 focus:border-[#22c0d4] focus:outline-none focus:ring-1 focus:ring-[#22c0d4]"
                  />
                </div>
              </div>

              {searchFellBack && (
                <p className="text-sm text-[#081129]/70 mb-6">
                  No tests matched &ldquo;
                  {/* The visitor's own words: never sent for translation. */}
                  <span data-no-translate="true">
                    {filters.searchQuery.trim()}
                  </span>
                  &rdquo;. Showing other tests instead.
                </p>
              )}

              {showLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-[420px] bg-[#081129]/5 animate-pulse rounded-2xl"
                    />
                  ))}
                </div>
              ) : readFailed ? (
                <ReadFailed
                  message="We could not load tests just now."
                  busy={shownRead.busy}
                  onRetry={() => void shownRead.retry()}
                />
              ) : displayTests.length === 0 ? (
                <p className="text-center text-sm text-[#081129]/70 py-12">
                  {hasSearch
                    ? "No tests found for this search."
                    : "We list no tests here at the moment."}
                </p>
              ) : (
                <>
                  <AffiliateCommissionNote className="mb-4" />
                  <SearchResultGroups
                    words={filters.searchQuery.trim()}
                    rows={displayTests.slice(0, visibleCount)}
                    matchOf={(test) => test.searchMatch}
                    gridClassName="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
                    renderRow={renderCard}
                  />
                  {displayTests.length > visibleCount && (
                    <div className="flex justify-center mt-8">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                        className="rounded-full border border-[#22c0d4]/60 px-6 py-2.5 text-sm font-semibold text-[#0a8fa0] transition-colors hover:bg-[#22c0d4] hover:text-[#081129]"
                      >
                        Show more tests ({displayTests.length - visibleCount}{" "}
                        remaining)
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>

          <CategoryPageBottom
            benefitsTitle="Why compare with YourHealth Checkup?"
            benefits={[
              COMPARE_BENEFITS[0],
              COMPARE_BENEFITS[1],
              COMPARE_BENEFITS[2],
            ]}
          />
        </MainLayout>
      </div>
    </ErrorBoundary>
  );
};

export default CompareTests;
