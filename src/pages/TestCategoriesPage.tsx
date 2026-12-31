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
  title: "Test categories | YourHealth Checkup",
  description:
    "Browse every clinically validated private health test from trusted UK providers. Filter by category and compare prices, biomarkers, and turnaround times.",
  keywords:
    "test categories, private blood tests, health screening, compare tests UK",
  canonical: "https://myhealthcheckup.co.uk/test-categories",
};

const BENEFITS = [
  {
    icon: Shield,
    title: "Accreditation from the registers",
    description:
      "A UKAS or CQC badge shows only where we hold the register reference",
  },
  {
    icon: FlaskConical,
    title: "Transparent pricing",
    description:
      "Full biomarker lists and total costs shown up front — no hidden fees",
  },
  {
    icon: Scale,
    title: "Editorially independent",
    description:
      "Comparison ranking is never influenced by provider commercials",
  },
] as const;

const BENEFITS_TUPLE: [
  (typeof BENEFITS)[0],
  (typeof BENEFITS)[1],
  (typeof BENEFITS)[2],
] = [BENEFITS[0], BENEFITS[1], BENEFITS[2]];

const PILL_LABEL = "All test categories";
const SUBTITLE =
  "Every listed test from the UK providers we compare, with prices, biomarkers and result times.";
const BENEFITS_TITLE = "Why Compare Through YourHealth Checkup?";

const TestCategoriesPage = () => {
  const { data: tests, isLoading, isFetching, error, refetch } = useAllTests();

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
      headline="Browse tests by category"
      subtitle={SUBTITLE}
      tests={tests}
      benefitsTitle={BENEFITS_TITLE}
      benefits={BENEFITS_TUPLE}
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Test categories" }]}
    />
  );
};

export default TestCategoriesPage;
