import { useProviderRatings } from "@/hooks/queries/useProviderRatings";
import {
  ShowMoreTests,
  useShownTests,
} from "@/components/common/ShowMoreTests";
import { AffiliateCommissionNote } from "@/components/compliance/AffiliateCommissionNote";
import { useId, useState, useMemo } from "react";
import { Helmet } from "react-helmet-async";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { CategoryStandardHero } from "./CategoryStandardHero";
import { CategoryFilters } from "./CategoryFilters";
import CategoryPageBottom from "@/components/sections/CategoryPageBottom";
import { UniversalTestCard } from "@/components/cards/UniversalTestCard";
import { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/router-compat";
import { categoryMenuIconFor } from "@/components/header/menuIcons";

import type { RouteOffer } from "@/lib/collection-routes";
import { categoryLabel } from "@/lib/category-label";
import { fromCategoryTestItem } from "@/lib/universalTestAdapter";
import { TestLinksWithoutScript } from "@/components/common/TestLinksWithoutScript";
import { baseTestId } from "@/lib/collectionVariants";
import { offerAvailability, soldOutLast } from "@/lib/stock";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import { useTestDetailsByIds } from "@/hooks/queries/useTestDetailsByIds";
import { firstScreenDetailIds } from "@/lib/first-screen-details";
import { useHydrated } from "@tanstack/react-router";
import { normalizeBiomarkers } from "@/utils/normalize-biomarkers";

/* ───────── Types ───────── */
export interface CategoryTestItem {
  id: string | number;
  providerId?: string;
  popular?: boolean;
  badgeColor: string;
  provider: string;
  /** The provider's price for the test alone. */
  testPrice: number | null;
  /**
   * The routes this card covers, cheapest first, each with its own whole
   * price. Required, so a page cannot list a price without its route.
   */
  routes: readonly RouteOffer[] | null;
  /** The headline price: the cheapest route on this card. Used to sort. */
  priceNum: number | null;
  /** The headline price and its route in words. */
  price: string;
  turnaround: string | null;
  turnaroundDays: number;
  /** The number the provider states, null when it states none. */
  biomarkerCount: number | null;
  /** The provider's own words for it, when a bare number would misstate it. */
  countLabel?: string | null;
  title: string;
  /** The provider's own words: undefined until they are read, null when none. */
  desc: string | null | undefined;
  detailsDeferred?: boolean;
  biomarkers: string[];
  /** The database's label (or slug) for the test. Null when it has none. */
  category: string | null;
  collection?: string | null;
  url?: string;
  /** provider_tests.url_verified: null = never checked, true = passed, false = last check failed. */
  url_verified?: boolean | null;
  /** Provider product-packaging image */
  imageUrl?: string;
  /** True when the entry is a provider add-on rather than a standalone test. */
  isAddon?: boolean;
  /** Provider's verbatim purchase requirement for an add-on. */
  purchaseNotes?: string | null;
  /** Real provider flags; text heuristics are only used when these are absent. */
  homeKitAvailable?: boolean | null;
  clinicVisitAvailable?: boolean | null;
  /** provider_tests.in_stock. Null or absent when the provider states neither. */
  inStock?: boolean | null;
}

export interface BenefitItem {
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
  headline: string;
  subtitle: string;
  /* Test data */
  tests: CategoryTestItem[];
  /**
   * How the read behind `tests` stands, for a page that does not show its own
   * loading and error screens. An empty list alone reads as "no tests".
   */
  read?: { loading: boolean; failed: boolean; retry: () => void };
  /** Menu entry whose colour the cards of this page take. It names nothing. */
  categoryAccent?: string;
  /* Bottom section */
  benefitsTitle: string;
  benefits: [BenefitItem, BenefitItem, BenefitItem];
  /* Breadcrumb */
  breadcrumbs: BreadcrumbSegment[];
  /* Optional compare URL */
  /** Optional subsection navigation rendered under the hero. */
  subsectionNav?: React.ReactNode;
}

/** Orders by price, with a test that has none after every one that does. */
const unpricedLast = (
  a: CategoryTestItem,
  b: CategoryTestItem,
  compare: (x: number, y: number) => number,
): number => {
  if (a.priceNum == null || b.priceNum == null)
    return Number(a.priceNum == null) - Number(b.priceNum == null);
  return compare(a.priceNum, b.priceNum);
};

export function CategoryPageLayout({
  seoTitle,
  seoDescription,
  seoKeywords,
  canonicalUrl,
  headline,
  subtitle,
  tests,
  read,
  categoryAccent,
  benefitsTitle,
  benefits,
  breadcrumbs,
  subsectionNav,
}: CategoryPageLayoutProps) {
  const { getRating } = useProviderRatings();
  const { isSoldOut } = useSoldOutTests();
  const [sort, setSort] = useState("popular");
  const gridId = useId();
  const { shown, showMore } = useShownTests(`${canonicalUrl} ${headline}`);
  // First-screen details arrive with the page (same key as the route's
  // prefetch); the remaining cards fetch theirs once the page is interactive.
  const hydrated = useHydrated();
  const firstScreenIds = useMemo(() => firstScreenDetailIds(tests), [tests]);
  const laterIds = useMemo(() => {
    if (!hydrated) return [];
    const first = new Set(firstScreenIds);
    return tests
      .filter((test) => test.detailsDeferred && !first.has(String(test.id)))
      .map((test) => String(test.id));
  }, [hydrated, tests, firstScreenIds]);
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
              desc: detail.description,
              biomarkers: normalizeBiomarkers(detail.biomarkersList),
            }
          : test;
      }),
    [tests, details],
  );

  const hasRatings = useMemo(
    () => tests.some((test) => getRating(test.providerId ?? test.provider)),
    [tests, getRating],
  );
  const filtered = useMemo(() => {
    const sorted = [...hydratedTests];
    switch (sort) {
      case "price-asc":
        sorted.sort((a, b) => unpricedLast(a, b, (x, y) => x - y));
        break;
      case "price-desc":
        sorted.sort((a, b) => unpricedLast(a, b, (x, y) => y - x));
        break;
      case "biomarkers":
        sorted.sort(
          (a, b) => (b.biomarkerCount ?? 0) - (a.biomarkerCount ?? 0),
        );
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
    return soldOutLast(sorted, (test) => isSoldOut(String(test.id)));
  }, [hydratedTests, sort, getRating, isSoldOut]);

  const priced = filtered.filter((t) => (t.priceNum ?? 0) > 0);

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
              // Google refuses a product with no offer, so an unpriced test
              // is counted but not described here.
              itemListElement: priced.slice(0, 50).map((t, i) => ({
                "@type": "ListItem",
                position: i + 1,
                item: {
                  "@type": "Product",
                  name: t.title,
                  ...(t.desc ? { description: t.desc } : {}),
                  ...(categoryLabel(t.category)
                    ? { category: categoryLabel(t.category) }
                    : {}),
                  brand: { "@type": "Brand", name: t.provider },
                  offers: {
                    "@type": "Offer",
                    price: t.priceNum,
                    priceCurrency: "GBP",
                    // The collection route this price buys.
                    description: t.price,
                    ...offerAvailability(
                      isSoldOut(String(t.id)) ? false : t.inStock,
                    ),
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

        <main className="flex-1">
          <CategoryStandardHero pillLabel={headline} subtitle={subtitle} />
          {subsectionNav}

          {/* Filter + Sort + Cards */}
          <section className="pt-12 sm:pt-16 pb-10 sm:pb-14 px-4 sm:px-6 lg:px-12 xl:px-16 bg-white">
            <div className="max-w-6xl mx-auto">
              <CategoryFilters
                sort={sort === "rating" && !hasRatings ? "popular" : sort}
                hasRatings={hasRatings}
                onSortChange={setSort}
                resultCount={filtered.length}
              />

              {/* Each card has a Book button, so the page says how we are
                  paid before the first one. */}
              <AffiliateCommissionNote className="mb-4" />

              {/* Cards grid */}
              <div
                id={gridId}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch"
              >
                {filtered.slice(0, shown).map((test, index) => (
                  <UniversalTestCard
                    key={test.id}
                    // The largest first-screen picture is one of the first
                    // two rows of cards (which one depends on the photos), so
                    // none of them is lazy; only the first is high priority.
                    priority={index === 0 ? true : index < 6 ? "eager" : false}
                    imageSizes="(min-width: 1280px) 313px, (min-width: 1024px) calc((100vw - 136px) / 3 - 58px), (min-width: 640px) calc((100vw - 68px) / 2 - 58px), calc(100vw - 90px)"
                    className="w-full h-full"
                    test={{
                      ...fromCategoryTestItem(test),
                      category_color: categoryAccent
                        ? categoryMenuIconFor(categoryAccent).color
                        : test.badgeColor,
                    }}
                  />
                ))}
              </div>

              <ShowMoreTests
                shown={shown}
                total={filtered.length}
                controls={gridId}
                onMore={showMore}
              />
              <TestLinksWithoutScript
                tests={filtered.slice(shown).map((test) => ({
                  id: test.id,
                  providerId: test.providerId ?? test.provider,
                  name: test.title,
                }))}
              />

              {filtered.length === 0 && (
                <div className="text-center py-16 text-slate-700">
                  {read?.failed ? (
                    <>
                      <p role="alert" className="text-base font-semibold">
                        We could not load these tests.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-4"
                        disabled={read.loading}
                        onClick={read.retry}
                      >
                        Try again
                      </Button>
                    </>
                  ) : read?.loading ? (
                    <p role="status" className="text-base font-semibold">
                      Loading tests
                    </p>
                  ) : (
                    <>
                      <p className="text-base font-semibold">
                        We list no tests here at the moment.
                      </p>
                      <Button asChild variant="outline" className="mt-4">
                        <Link to="/compare">Browse all tests</Link>
                      </Button>
                    </>
                  )}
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
    </>
  );
}
