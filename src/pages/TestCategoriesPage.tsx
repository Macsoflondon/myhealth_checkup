import { useMemo } from "react";
import { Shield, FlaskConical, Scale } from "lucide-react";
import { CategoryPageLayout } from "@/components/category/CategoryPageLayout";
import {
  CategoryStatusShell,
  CategoryLoadingSkeleton,
  CategoryErrorState,
  CategoryEmptyState,
} from "@/components/category/CategoryStatusStates";
import { useAllTests } from "@/hooks/queries/useAllTests";

const SEO = {
  title: "Test categories | myhealth checkup",
  description:
    "Browse every private health test we list from UK providers. Filter by category and compare prices, biomarkers and turnaround times.",
  keywords:
    "test categories, private blood tests, health screening, compare tests UK, UKAS accredited",
  canonical: "https://myhealthcheckup.co.uk/test-categories",
};

const BENEFITS = [
  {
    icon: Shield,
    title: "UKAS-accredited labs",
    description:
      "Listed providers send samples to UKAS-accredited UK laboratories",
  },
  {
    icon: FlaskConical,
    title: "Transparent pricing",
    description:
      "Full biomarker lists and prices up front, with collection fees shown separately where a provider charges them",
  },
  {
    icon: Scale,
    title: "Editorially independent",
    description:
      "Providers cannot pay for a higher position. Our affiliate disclosure explains how we earn money",
  },
] as const;

const BENEFITS_TUPLE: [
  (typeof BENEFITS)[0],
  (typeof BENEFITS)[1],
  (typeof BENEFITS)[2],
] = [BENEFITS[0], BENEFITS[1], BENEFITS[2]];

const PILL_LABEL = "All test categories";
const SUBTITLE =
  "Browse every test we list from UK providers and filter by category to compare prices, biomarkers and turnaround times.";
const BENEFITS_TITLE = "How we compare tests";

const TestCategoriesPage = () => {
  const { data: tests, isLoading, isFetching, error, refetch } = useAllTests();

  const filters = useMemo(() => {
    if (!tests) return ["All"];
    const unique = Array.from(new Set(tests.map((t) => t.tag)))
      .filter(Boolean)
      .sort();
    return ["All", ...unique];
  }, [tests]);

  if (isLoading || (isFetching && !tests)) {
    return (
      <CategoryStatusShell
        seoTitle={SEO.title}
        seoDescription={SEO.description}
        canonicalUrl={SEO.canonical}
        pillLabel={PILL_LABEL}
        subtitle={SUBTITLE}
        benefits={BENEFITS_TUPLE}
        benefitsTitle={BENEFITS_TITLE}
      >
        <CategoryLoadingSkeleton />
      </CategoryStatusShell>
    );
  }

  if (error) {
    return (
      <CategoryStatusShell
        seoTitle={SEO.title}
        seoDescription={SEO.description}
        canonicalUrl={SEO.canonical}
        pillLabel={PILL_LABEL}
        subtitle={SUBTITLE}
        benefits={BENEFITS_TUPLE}
        benefitsTitle={BENEFITS_TITLE}
      >
        <CategoryErrorState
          onRetry={() => refetch()}
          title="Couldn't load test categories"
        />
      </CategoryStatusShell>
    );
  }

  if (!tests || tests.length === 0) {
    return (
      <CategoryStatusShell
        seoTitle={SEO.title}
        seoDescription={SEO.description}
        canonicalUrl={SEO.canonical}
        pillLabel={PILL_LABEL}
        subtitle={SUBTITLE}
        benefits={BENEFITS_TUPLE}
        benefitsTitle={BENEFITS_TITLE}
      >
        <CategoryEmptyState title="No tests available yet" />
      </CategoryStatusShell>
    );
  }

  return (
    <CategoryPageLayout
      seoTitle={SEO.title}
      seoDescription={SEO.description}
      seoKeywords={SEO.keywords}
      canonicalUrl={SEO.canonical}
      pillLabel={PILL_LABEL}
      headline="Browse tests by category"
      subtitle={SUBTITLE}
      searchPlaceholder="Search by test name, biomarker, or category…"
      trustStats={[
        { value: "50,000+", label: "Tests compared" },
        { value: "4.8★", label: "Average rating" },
        { value: "8", label: "Trusted providers" },
      ]}
      filters={filters}
      tests={tests}
      benefitsTitle={BENEFITS_TITLE}
      benefits={BENEFITS_TUPLE}
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Test categories" }]}
      compareUrl="/compare"
    />
  );
};

export default TestCategoriesPage;
