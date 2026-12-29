import React, { useMemo } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useSearchParams } from "@/lib/router-compat";
import {
  Home,
  Shield,
  Clock,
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
  CategoryTestItem,
} from "@/components/category/CategoryPageLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  useAtHomeTests,
  type AtHomeTest,
} from "@/hooks/queries/useAtHomeTests";
import { AT_HOME_SECTIONS, findAtHomeSection } from "@/config/atHomeSections";
import { SubcategoryChips } from "@/components/category/SubcategoryChips";
import { normalizeBiomarkers } from "@/utils/normalize-biomarkers";
import { categoryMenuIconFor } from "@/components/header/menuIcons";
import { describeSampleType } from "@/lib/sampleType";
import { priceHeadline } from "@/lib/collection-routes";
import { homeKitFirst } from "@/lib/collectionVariants";

const SEO = {
  title: "Compare UK at-home health test kits | myhealth checkup",
  description:
    "Compare at-home test kits from UKAS-accredited UK providers. Home test kits posted to your door: finger-prick, QuickDraw, saliva, stool and urine samples, with prices, biomarkers and typical turnaround times.",
  keywords:
    "at home test kits, at home blood test, home testing kit, finger prick test, saliva test, stool test, private blood test UK",
  canonical: "https://myhealthcheckup.co.uk/at-home-tests",
};

const HERO_BENEFITS = [
  {
    icon: Home,
    title: "Delivered to your door",
    description:
      "Home test kits posted to your door: finger-prick, QuickDraw, saliva, stool and urine samples",
  },
  {
    icon: Shield,
    title: "UKAS accredited labs",
    description: "Every sample analysed by UKAS-accredited UK laboratories",
  },
  {
    icon: Clock,
    title: "Fast online results",
    description: "Typical turnaround in a few days, delivered securely online",
  },
] as const;

const cleanName = (name: string) =>
  name
    .replace(/\s*[-–|].*$/, "")
    .replace(/\s+Blood Test$/i, "")
    .replace(/\s+for Enhanced Health$/i, "")
    .replace(/\s*\| Book Online today$/i, "");

const parseTurnaroundDays = (turnaround: string): number => {
  const match = turnaround.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 5;
};

const toCategoryTestItem = (test: AtHomeTest): CategoryTestItem => {
  const tag = test.category || "General Health";
  // This page is about home kits, so the kit price leads.
  const routes = homeKitFirst(test.collection_routes);
  const headline = priceHeadline({ ...test, collection_routes: routes });
  const biomarkers = normalizeBiomarkers(test.biomarkers_list);
  return {
    id: test.id,
    providerId: test.provider_id,
    popular: test.is_popular,
    badge: tag,
    badgeColor: categoryMenuIconFor("At Home Test Kits").color,
    provider: test.provider_id,
    testPrice: test.price,
    routes,
    priceNum: headline.amount ?? 0,
    price: `${headline.text} (${headline.shortLabel})`,
    turnaround: test.turnaround_days_text || "2–5 days",
    turnaroundDays: parseTurnaroundDays(test.turnaround_days_text || "5"),
    biomarkerCount: test.biomarker_count || biomarkers.length || 0,
    title: cleanName(test.test_name),
    desc:
      test.description ||
      `At-home test (${describeSampleType(test.sample_type).label ?? "self-collected sample"}) analysed by a UKAS-accredited UK lab.`,
    biomarkers,
    tag,
    collection: test.sample_type || "At-home kit",
    url_verified: test.url_verified,
    url: test.url || undefined,
    imageUrl: test.image_url || undefined,
    homeKitAvailable: test.home_kit_available,
    clinicVisitAvailable: test.clinic_visit_available,
  } satisfies CategoryTestItem;
};

const StatusShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <>
    <Helmet></Helmet>
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1">
        <CategoryStandardHero
          pillLabel="At-home test kits"
          subtitle="Compare at-home test kits from UKAS-accredited UK providers: finger-prick, saliva, stool and urine samples, with clear pricing, full biomarker lists and typical turnaround times."
        />
        <section className="pt-8 pb-[72px] px-4 sm:px-6 lg:px-10 bg-white min-h-[60vh]">
          <div className="max-w-[1280px] mx-auto">{children}</div>
        </section>
        <CategoryPageBottom
          topic="At-home test kits"
          guidesTitle="At Home Test Kit Guides"
          benefitsTitle="Why choose at home testing?"
          benefits={[HERO_BENEFITS[0], HERO_BENEFITS[1], HERO_BENEFITS[2]]}
        />
      </main>
      <Footer />
    </div>
  </>
);

const LoadingSkeleton: React.FC = () => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
    {Array.from({ length: 9 }).map((_, i) => (
      <Skeleton
        key={i}
        className="w-full h-[240px] rounded-2xl bg-black/[0.06]"
      />
    ))}
  </div>
);

const ErrorState: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
  <div className="text-center py-20 max-w-md mx-auto">
    <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-destructive/15 mb-5">
      <AlertCircle className="h-7 w-7 text-destructive" />
    </div>
    <h2 className="text-2xl font-bold text-[#060b18] mb-2">
      Couldn't load at-home test kits
    </h2>
    <p className="text-[#060b18]/75 mb-6">
      Something went wrong while fetching the latest kits. Please check your
      connection and try again.
    </p>
    <Button onClick={onRetry} variant="secondary" className="gap-2">
      <RotateCw className="h-4 w-4" /> Retry
    </Button>
  </div>
);

const EmptyState: React.FC = () => (
  <div className="text-center py-20 max-w-md mx-auto">
    <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-black/[0.06] mb-5">
      <Inbox className="h-7 w-7 text-[#060b18]/70" />
    </div>
    <h2 className="text-2xl font-bold text-[#060b18] mb-2">
      No at home test kits available yet
    </h2>
    <p className="text-[#060b18]/75 mb-6">
      We're updating our catalogue. Browse the full comparison hub to find the
      right test for you.
    </p>
    <Button asChild variant="secondary">
      <Link to="/compare">Browse all tests</Link>
    </Button>
  </div>
);

const AtHomeTestsPage: React.FC = () => {
  const {
    data: atHomeTests,
    isLoading,
    error,
    refetch,
    isFetching,
  } = useAtHomeTests();
  const [params] = useSearchParams();
  const section = findAtHomeSection(params.get("subcategory"));

  const totalKits = atHomeTests?.length ?? 0;

  /** Health-area chips, limited to areas that currently have kits. */
  const sectionChips = useMemo(
    () =>
      AT_HOME_SECTIONS.filter((def) =>
        (atHomeTests ?? []).some((t) =>
          def.categories.includes(t.canonical_category ?? ""),
        ),
      ).map((def) => ({ slug: def.slug, label: def.label })),
    [atHomeTests],
  );

  const tests: CategoryTestItem[] = useMemo(() => {
    if (!atHomeTests) return [];
    if (section) {
      return atHomeTests
        .filter((t) => section.categories.includes(t.canonical_category ?? ""))
        .map(toCategoryTestItem);
    }
    // Landing view: every kit, tagged by health area so the top filter pills
    // match the shared category layout.
    return atHomeTests.map((t) => {
      const area = AT_HOME_SECTIONS.find((def) =>
        def.categories.includes(t.canonical_category ?? ""),
      );
      const item = toCategoryTestItem(t);
      return area ? { ...item, tag: area.label, badge: area.label } : item;
    });
  }, [atHomeTests, section]);

  const filters = useMemo(() => {
    const unique = Array.from(new Set(tests.map((t) => t.tag))).filter(Boolean);
    return ["All", ...unique];
  }, [tests]);

  if (isLoading || (isFetching && !atHomeTests)) {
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

  if (totalKits === 0) {
    return (
      <StatusShell>
        <EmptyState />
      </StatusShell>
    );
  }

  if (!section) {
    return (
      <CategoryPageLayout
        seoTitle={SEO.title}
        seoDescription={SEO.description}
        seoKeywords={SEO.keywords}
        canonicalUrl={SEO.canonical}
        pillLabel="At-home test kits"
        headline="At-home test kits"
        subtitle="Compare at-home test kits from UKAS-accredited UK providers: finger-prick, saliva, stool and urine samples, with clear pricing, full biomarker lists and typical turnaround times."
        searchPlaceholder="Search by test name or biomarker…"
        trustStats={[
          { value: `${tests.length}`, label: "At-home kits" },
          { value: "UKAS", label: "Accredited labs" },
          { value: "Fast", label: "Online results" },
        ]}
        filters={filters}
        tests={tests}
        subsectionNav={
          <SubcategoryChips
            canonicalCategory="at-home"
            parentPath="/at-home-tests"
            activeSlug={null}
            items={sectionChips}
          />
        }
        categoryAccent="At Home Test Kits"
        benefitsTitle="Why choose at home testing?"
        benefits={[HERO_BENEFITS[0], HERO_BENEFITS[1], HERO_BENEFITS[2]]}
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "At-home test kits" },
        ]}
      />
    );
  }

  return (
    <CategoryPageLayout
      seoTitle={`${section.label} at-home test kits | myhealth checkup`}
      seoDescription={`Compare ${section.label.toLowerCase()} at-home test kits from UKAS-accredited UK labs, with prices, biomarkers and typical turnaround times.`}
      seoKeywords={SEO.keywords}
      canonicalUrl={`${SEO.canonical}?subcategory=${section.slug}`}
      pillLabel={`${section.label} at-home test kits`}
      headline={`${section.label} at-home test kits`}
      subtitle={section.desc}
      searchPlaceholder="Search by test name or biomarker…"
      trustStats={[
        { value: `${tests.length}`, label: `${section.label} kits` },
        { value: "UKAS", label: "Accredited labs" },
        { value: "Fast", label: "Online results" },
      ]}
      filters={filters}
      tests={tests}
      subsectionNav={
        <SubcategoryChips
          canonicalCategory="at-home"
          parentPath="/at-home-tests"
          activeSlug={section.slug}
          items={sectionChips}
        />
      }
      categoryAccent="At Home Test Kits"
      benefitsTitle="Why choose at home testing?"
      benefits={[HERO_BENEFITS[0], HERO_BENEFITS[1], HERO_BENEFITS[2]]}
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "At-home test kits", href: "/at-home-tests" },
        { label: section.label },
      ]}
    />
  );
};

export default AtHomeTestsPage;
