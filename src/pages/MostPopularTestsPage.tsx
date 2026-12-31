import {
  TURNAROUND_NOT_STATED,
  turnaroundSortDays,
} from "@/lib/resolve-test-fields";
import React, { useMemo } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "@/lib/router-compat";
import {
  Star,
  TrendingUp,
  Shield,
  AlertCircle,
  Inbox,
  RotateCw,
} from "lucide-react";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { CategoryStandardHero } from "@/components/category/CategoryStandardHero";
import CategoryPageBottom from "@/components/sections/CategoryPageBottom";
import {
  CategoryPageLayout,
  type BenefitItem,
  type CategoryTestItem,
} from "@/components/category/CategoryPageLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { usePopularTestsFromDatabase } from "@/hooks/usePopularTestsFromDatabase";
import { categoryMenuIconFor } from "@/components/header/menuIcons";
import { priceHeadline } from "@/lib/collection-routes";

const SEO = {
  title: "Most popular tests | YourHealth Checkup",
  description:
    "Provider best sellers first, then other listed blood tests, with prices, biomarkers and result times.",
  keywords:
    "popular health tests, blood tests, health screening, comprehensive health check",
  canonical: "https://myhealthcheckup.co.uk/popular-tests",
};

/** What this page does. Each line is true of the code and the data. */
const HERO_BENEFITS: [BenefitItem, BenefitItem, BenefitItem] = [
  {
    icon: Star,
    title: "Provider best sellers first",
    description:
      "Tests that a provider lists among its best sellers lead the page",
  },
  {
    icon: TrendingUp,
    title: "What each test measures",
    description: "Cards list the biomarkers the provider publishes",
  },
  {
    icon: Shield,
    title: "Prices read four times a day",
    description: "We read each provider's price every six hours",
  },
];

const cleanName = (name: string) =>
  name
    .replace(/\s*[-–|].*$/, "")
    .replace(/\s+Blood Test$/i, "")
    .replace(/\s+for Enhanced Health$/i, "")
    .replace(/\s*\| Book Online today$/i, "");

/** Wrapper that renders the standard hero + a content slot (skeleton / error / empty). */
const StatusShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <>
    <Helmet></Helmet>
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1">
        <CategoryStandardHero pillLabel="Most popular" />
        <section className="py-12 sm:py-16 px-4 sm:px-6 lg:px-12 xl:px-16 bg-[#08122b] min-h-[60vh]">
          <div className="max-w-6xl mx-auto">{children}</div>
        </section>
        <CategoryPageBottom
          benefitsTitle="How this page works"
          benefits={HERO_BENEFITS}
        />
      </main>
      <Footer />
    </div>
  </>
);

const LoadingSkeleton: React.FC = () => (
  <>
    {/* Filter bar skeleton */}
    <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-24 rounded-full bg-white/10" />
        ))}
      </div>
      <Skeleton className="h-10 w-48 rounded-md bg-white/10" />
    </div>
    {/* Card grid skeleton */}
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 justify-items-center">
      {Array.from({ length: 8 }).map((_, i) => (
        <Skeleton
          key={i}
          className="w-full max-w-[340px] h-[440px] rounded-2xl bg-white/10"
        />
      ))}
    </div>
  </>
);

const ErrorState: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
  <div className="text-center py-20 max-w-md mx-auto">
    <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-destructive/15 mb-5">
      <AlertCircle className="h-7 w-7 text-destructive" />
    </div>
    <h2 className="text-2xl font-bold text-white mb-2">
      Couldn't load popular tests
    </h2>
    <p className="text-white/90 mb-6">
      Something went wrong while fetching the latest tests. Please check your
      connection and try again.
    </p>
    <Button onClick={onRetry} variant="secondary" className="gap-2">
      <RotateCw className="h-4 w-4" /> Retry
    </Button>
  </div>
);

const EmptyState: React.FC = () => (
  <div className="text-center py-20 max-w-md mx-auto">
    <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-white/10 mb-5">
      <Inbox className="h-7 w-7 text-white/90" />
    </div>
    <h2 className="text-2xl font-bold text-white mb-2">
      No popular tests available yet
    </h2>
    <p className="text-white/90 mb-6">
      We're updating our catalogue. Browse the full comparison hub to find the
      right test for you.
    </p>
    <Button asChild variant="secondary">
      <Link to="/compare">Browse all tests</Link>
    </Button>
  </div>
);

const MostPopularTestsPage = () => {
  const {
    data: popularTests,
    isLoading,
    error,
    refetch,
    isFetching,
  } = usePopularTestsFromDatabase(24);

  const tests: CategoryTestItem[] = useMemo(() => {
    if (!popularTests) return [];
    return popularTests.map((t) => {
      const tag = t.category || "General Health";
      const headline = priceHeadline(t);
      return {
        id: t.id,
        providerId: t.provider_id,
        popular: t.is_popular === true,
        badge: tag,
        badgeColor: categoryMenuIconFor("Most popular tests").color,
        provider: t.provider_name,
        testPrice: t.price,
        routes: t.collection_routes,
        priceNum: headline.amount ?? 0,
        price: `${headline.text} (${headline.shortLabel})`,
        turnaround: t.turnaround_time || TURNAROUND_NOT_STATED,
        turnaroundDays: turnaroundSortDays(t.turnaround_time),
        biomarkerCount: t.biomarker_count || 0,
        countLabel: t.count_label ?? null,
        title: cleanName(t.test_name),
        desc: t.description || "",
        biomarkers: t.markers || [],
        tag,
        collection: t.sample_type || "",
        url: t.url || undefined,
        url_verified: t.url_verified ?? null,
        imageUrl: t.image_url,
        isAddon: t.is_addon,
      } satisfies CategoryTestItem;
    });
  }, [popularTests]);

  if (isLoading || (isFetching && !popularTests)) {
    return (
      <StatusShell>
        <LoadingSkeleton />
      </StatusShell>
    );
  }

  if (error) {
    return (
      <StatusShell>
        <ErrorState onRetry={() => refetch()} />
      </StatusShell>
    );
  }

  if (tests.length === 0) {
    return (
      <StatusShell>
        <EmptyState />
      </StatusShell>
    );
  }

  return (
    <CategoryPageLayout
      seoTitle={SEO.title}
      seoDescription={SEO.description}
      seoKeywords={SEO.keywords}
      canonicalUrl={SEO.canonical}
      headline="Most popular tests"
      subtitle="Tests that providers list among their best sellers come first, followed by other listed tests."
      tests={tests}
      categoryAccent="Most popular tests"
      benefitsTitle="How this page works"
      benefits={HERO_BENEFITS}
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Popular tests" }]}
    />
  );
};

export default MostPopularTestsPage;
