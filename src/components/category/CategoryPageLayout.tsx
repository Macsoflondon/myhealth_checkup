import { useProviderRatings } from "@/hooks/queries/useProviderRatings";
import { useState, useMemo } from "react";
import { Helmet } from "react-helmet-async";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { CategoryStandardHero } from "./CategoryStandardHero";
import { CategoryFilters } from "./CategoryFilters";
import { CategoryCompareDrawer, CompareItem } from "./CategoryCompareDrawer";
import CategoryPageBottom from "@/components/sections/CategoryPageBottom";
import { UnifiedTestCard } from "@/components/cards/UnifiedTestCard";
import { LucideIcon } from "lucide-react";
import { Search } from "lucide-react";
import { categoryMenuIconFor } from "@/components/header/menuIcons";

const isFromPriceLabel = (value: string) => /^from\s+/i.test(value.trim());

import type { CollectionVariant } from "@/lib/collectionVariants";
import { baseTestId } from "@/lib/collectionVariants";
import { useTestDetailsByIds } from "@/hooks/queries/useTestDetailsByIds";
import { firstScreenDetailIds } from "@/lib/first-screen-details";
import { useHydrated } from "@tanstack/react-router";
import { normalizeBiomarkers } from "@/utils/normalize-biomarkers";

/* ───────── Types ───────── */
export interface CategoryTestItem {
  id: string | number;
  providerId?: string;
  popular?: boolean;
  badge?: string;
  badgeColor: string;
  provider: string;
  priceNum: number;
  price: string;
  turnaround: string;
  turnaroundDays: number;
  biomarkerCount: number;
  title: string;
  desc: string;
  detailsDeferred?: boolean;
  biomarkers: string[];
  tag: string;
  collection?: string;
  url?: string;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  /** Provider product-packaging image */
  imageUrl?: string;
  collectionOptions?: unknown;
  /** True when the entry is a provider add-on rather than a standalone test. */
  isAddon?: boolean;
  /** Provider's verbatim purchase requirement for an add-on. */
  purchaseNotes?: string | null;
  /** Collection-route listing this card represents. */
  routeVariant?: CollectionVariant | null;
  /** Real provider flags; text heuristics are only used when these are absent. */
  homeKitAvailable?: boolean | null;
  clinicVisitAvailable?: boolean | null;
}

interface BenefitItem {
  icon: LucideIcon;
  title: string;
  description: string;
}

interface BreadcrumbSegment {
  label: string;
  href?: string;
}

export interface CategoryPageLayoutProps {
  /* SEO */
  seoTitle: string;
  seoDescription: string;
  seoKeywords?: string;
  canonicalUrl: string;
  /* Hero */
  pillLabel: string;
  headline: string;
  subtitle: string;
  searchPlaceholder: string;
  trustStats: { value: string; label: string }[];
  /* Filters */
  filters: string[];
  /* Test data */
  tests: CategoryTestItem[];
  /** Parent navigation category used by card accent pills on category-specific routes. */
  categoryAccent?: string;
  /* Bottom section */
  benefitsTitle: string;
  benefits: [BenefitItem, BenefitItem, BenefitItem];
  /* Breadcrumb */
  breadcrumbs: BreadcrumbSegment[];
  breadcrumbBackLabel?: string;
  /* Optional compare URL */
  compareUrl?: string;
  /** Optional subsection navigation rendered under the hero. */
  subsectionNav?: React.ReactNode;
}

export function CategoryPageLayout({
  seoTitle,
  seoDescription,
  seoKeywords,
  canonicalUrl,
  pillLabel,
  headline,
  subtitle,
  searchPlaceholder,
  trustStats,
  filters,
  tests,
  categoryAccent,
  benefitsTitle,
  benefits,
  breadcrumbs,
  subsectionNav,
  breadcrumbBackLabel = "Back",
  compareUrl = "/compare",
}: CategoryPageLayoutProps) {
  const [activeFilter, setActiveFilter] = useState("All");
  const [search, setSearch] = useState("");
  const { getRating } = useProviderRatings();
  const [sort, setSort] = useState("popular");
  const [compared, setCompared] = useState<CategoryTestItem[]>([]);
  // First-screen details arrive with the page (same key as the route's
  // prefetch); the remaining cards fetch theirs once the page is interactive.
  const hydrated = useHydrated();
  const firstScreenIds = useMemo(() => firstScreenDetailIds(tests), [tests]);
  const laterIds = useMemo(() => {
    if (!hydrated) return [];
    const first = new Set(firstScreenIds);
    return tests
      .filter(
        (test) =>
          test.detailsDeferred &&
          !first.has(String(test.id)) &&
          (activeFilter === "All" || test.tag === activeFilter),
      )
      .map((test) => String(test.id));
  }, [hydrated, tests, firstScreenIds, activeFilter]);
  const firstScreenDetails = useTestDetailsByIds(firstScreenIds);
  const laterDetails = useTestDetailsByIds(laterIds);
  const details = useMemo(
    () => ({ ...laterDetails, ...firstScreenDetails }),
    [laterDetails, firstScreenDetails],
  );
  const hydratedTests = useMemo(
    () =>
      tests.map((test) => {
        const detail = details[baseTestId(String(test.id))];
        return detail
          ? {
              ...test,
              desc: detail.description || test.desc,
              biomarkers: normalizeBiomarkers(detail.biomarkersList),
              collectionOptions: detail.collectionOptions,
            }
          : test;
      }),
    [tests, details],
  );

  const toggleCompare = (test: CategoryTestItem) => {
    setCompared((prev) => {
      if (prev.find((t) => t.id === test.id))
        return prev.filter((t) => t.id !== test.id);
      if (prev.length >= 3) return prev;
      return [...prev, test];
    });
  };

  const filtered = useMemo(() => {
    let list = hydratedTests;
    if (activeFilter !== "All")
      list = list.filter((t) => t.tag === activeFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.desc.toLowerCase().includes(q) ||
          t.biomarkers.some((b) => b.toLowerCase().includes(q)),
      );
    }
    const sorted = [...list];
    switch (sort) {
      case "price-asc":
        sorted.sort((a, b) => a.priceNum - b.priceNum);
        break;
      case "price-desc":
        sorted.sort((a, b) => b.priceNum - a.priceNum);
        break;
      case "biomarkers":
        sorted.sort((a, b) => b.biomarkerCount - a.biomarkerCount);
        break;
      case "turnaround":
        sorted.sort((a, b) => a.turnaroundDays - b.turnaroundDays);
        break;
      case "rating":
        sorted.sort(
          (a, b) =>
            (getRating(b.providerId ?? b.provider)?.rating ?? 0) -
            (getRating(a.providerId ?? a.provider)?.rating ?? 0),
        );
        break;
      case "popular":
      default:
        sorted.sort((a, b) => (b.popular ? 1 : 0) - (a.popular ? 1 : 0));
        break;
    }
    return sorted;
  }, [hydratedTests, activeFilter, search, sort, getRating]);

  const compareItems: CompareItem[] = compared.map((t) => ({
    id: t.id,
    title: t.title,
    price: t.price,
    badgeColor: t.badgeColor,
  }));

  // Derive per-filter accent colors from each tag's first matching test badgeColor
  const filterColors = useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of tests) {
      if (t.tag && !map[t.tag]) map[t.tag] = t.badgeColor;
    }
    return map;
  }, [tests]);

  return (
    <>
      <Helmet>
        {/* Title, description, canonical and og:* are owned by the route head()
            in src/routes so crawlers see them in the server-rendered HTML. */}
        {seoKeywords && <meta name="keywords" content={seoKeywords} />}

        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: seoTitle,
            description: seoDescription,
            url: canonicalUrl,
            breadcrumb: {
              "@type": "BreadcrumbList",
              itemListElement: breadcrumbs.map((b, i) => ({
                "@type": "ListItem",
                position: i + 1,
                name: b.label,
                ...(b.href
                  ? { item: `https://myhealthcheckup.co.uk${b.href}` }
                  : {}),
              })),
            },
            mainEntity: {
              "@type": "ItemList",
              numberOfItems: filtered.length,
              itemListElement: filtered.slice(0, 50).map((t, i) => ({
                "@type": "ListItem",
                position: i + 1,
                item: {
                  "@type": "Product",
                  name: t.title,
                  description: t.desc,
                  category: t.tag,
                  brand: { "@type": "Brand", name: t.provider },
                  aggregateRating: (() => {
                    const live = getRating(t.providerId ?? t.provider);
                    return live
                      ? {
                          "@type": "AggregateRating",
                          ratingValue: live.rating,
                          reviewCount: live.reviewCount,
                        }
                      : undefined;
                  })(),
                  offers: {
                    "@type": "Offer",
                    price: t.priceNum,
                    priceCurrency: "GBP",
                    availability: "https://schema.org/InStock",
                    seller: { "@type": "Organization", name: t.provider },
                    ...(t.url ? { url: t.url } : {}),
                  },
                },
              })),
            },
          })}
        </script>
      </Helmet>

      <div className="min-h-screen flex flex-col">
        <Header />

        <main
          className="flex-1"
          style={{ paddingBottom: compared.length > 0 ? 80 : 0 }}
        >
          <CategoryStandardHero pillLabel={headline} subtitle={subtitle} />
          {subsectionNav}

          {/* Filter + Sort + Cards */}
          <section className="pt-12 sm:pt-16 pb-10 sm:pb-14 px-4 sm:px-6 lg:px-12 xl:px-16 bg-white">
            <div className="max-w-6xl mx-auto">
              <CategoryFilters
                filters={filters}
                activeFilter={activeFilter}
                onFilterChange={setActiveFilter}
                sort={sort}
                onSortChange={setSort}
                resultCount={filtered.length}
                searchTerm={search || undefined}
                compareCount={compared.length}
                filterColors={filterColors}
              />

              {/* Cards grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
                {filtered.map((test, index) => (
                  <UnifiedTestCard
                    key={test.id}
                    // The largest first-screen picture is one of the first
                    // two rows of cards (which one depends on the photos), so
                    // none of them is lazy; only the first is high priority.
                    priority={index === 0 ? true : index < 6 ? "eager" : false}
                    imageSizes="(min-width: 1280px) 313px, (min-width: 1024px) calc((100vw - 136px) / 3 - 58px), (min-width: 640px) calc((100vw - 68px) / 2 - 58px), calc(100vw - 90px)"
                    category={categoryAccent ?? test.tag}
                    categoryColor={
                      categoryAccent
                        ? categoryMenuIconFor(categoryAccent).color
                        : test.badgeColor
                    }
                    badge={test.popular ? "Most popular" : test.badge}
                    name={test.title}
                    description={test.desc}
                    biomarkers={test.biomarkerCount}
                    results={test.turnaround}
                    collection={test.collection || "Home Kit"}
                    routeVariant={test.routeVariant}
                    price={test.priceNum}
                    priceFrom={isFromPriceLabel(test.price)}
                    markers={test.biomarkers}
                    provider={test.provider}
                    url={test.url}
                    ctaLabel="View details"
                    compareSelected={!!compared.find((c) => c.id === test.id)}
                    onCompareToggle={() => toggleCompare(test)}
                    className="w-full h-full"
                    testDetails={{
                      id: String(test.id),
                      provider_id:
                        test.providerId ||
                        (test.provider || "")
                          .toLowerCase()
                          .replace(/\s+/g, "-"),
                      test_name: test.title,
                      description: test.desc ?? null,
                      price: test.priceNum ?? null,
                      category: test.tag ?? null,
                      sample_type: test.collection ?? null,
                      biomarker_count: test.biomarkerCount ?? null,
                      url: test.url ?? null,
                      image_url: test.imageUrl ?? null,
                      is_addon: test.isAddon ?? false,
                      purchase_notes: test.purchaseNotes ?? null,

                      biomarkers_list: test.biomarkers ?? null,
                      turnaround_days_text: test.turnaround ?? null,
                      base_price: null,
                      collection_options: test.collectionOptions ?? null,
                    }}
                  />
                ))}
              </div>

              {filtered.length === 0 && (
                <div className="text-center py-16 text-muted-foreground">
                  <Search className="h-8 w-8 mx-auto mb-3 opacity-40" />
                  <div className="text-base font-semibold text-foreground mb-1">
                    No tests found
                  </div>
                  <div className="text-sm">
                    Try a different search term or filter
                  </div>
                </div>
              )}
            </div>
          </section>

          <CategoryPageBottom
            benefitsTitle={benefitsTitle}
            topic={headline}
            benefits={benefits}
          />
        </main>

        <Footer />
      </div>

      <CategoryCompareDrawer
        selected={compareItems}
        onRemove={(id) =>
          setCompared((prev) => prev.filter((t) => t.id !== id))
        }
        onClear={() => setCompared([])}
        compareUrl={compareUrl}
      />
    </>
  );
}
