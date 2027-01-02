import { useSearchParams } from "@/lib/router-compat";
import { Activity, HeartPulse, ShieldCheck } from "lucide-react";
import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { findMappedWellnessCategory } from "@/config/mappedCategories";
import { MappedCategoryPage } from "@/components/category/MappedCategoryPage";

const WellnessPage = () => {
  const [searchParams] = useSearchParams();
  const subSlug = searchParams.get("subcategory");

  const mapped = findMappedWellnessCategory(subSlug);
  if (mapped) {
    return (
      <MappedCategoryPage
        category={mapped}
        seoTitle={`${mapped.label} | YourHealth Checkup`}
        seoDescription={mapped.subtitle}
        seoKeywords={`${mapped.label.toLowerCase()}, private blood tests uk, health screening`}
        canonicalUrl={`https://myhealthcheckup.co.uk/wellness?subcategory=${mapped.slug}`}
        headline={mapped.label}
        subtitle={mapped.subtitle}
        benefitsTitle="Why choose wellness testing?"
        benefits={[
          {
            icon: ShieldCheck,
            title: "What they measure",
            description: "Each test page lists the biomarkers in the panel",
          },
          {
            icon: Activity,
            title: "Track progress",
            description: "Compare one result with the next",
          },
          {
            icon: HeartPulse,
            title: "After your result",
            description:
              "Take a result outside the range, or any symptom, to your GP",
          },
        ]}
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "General Wellness", href: "/wellness" },
          { label: mapped.label },
        ]}
      />
    );
  }

  return (
    <DbCategoryPage
      canonicalCategory="wellness"
      seoTitle="General health tests | YourHealth Checkup"
      seoDescription="Compare wellness blood tests from UK providers, with clear pricing, biomarker lists and typical turnaround times."
      seoKeywords="wellness blood tests, health screening, liver test, kidney test, cholesterol test, vitamin test"
      canonicalUrl="https://myhealthcheckup.co.uk/wellness"
      headline="General health tests"
      subtitle="Compare wellness and preventative blood tests from UK providers, with full biomarker lists, transparent pricing and typical turnaround times."
      benefitsTitle="Why choose wellness testing?"
      benefits={[
        {
          icon: ShieldCheck,
          title: "What they measure",
          description: "Each test page lists the biomarkers in the panel",
        },
        {
          icon: Activity,
          title: "Track progress",
          description: "Compare one result with the next",
        },
        {
          icon: HeartPulse,
          title: "After your result",
          description:
            "Take a result outside the range, or any symptom, to your GP",
        },
      ]}
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "General health tests" },
      ]}
    />
  );
};

export default WellnessPage;
