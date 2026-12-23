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
        seoTitle={`${mapped.label} | myhealth checkup`}
        seoDescription={mapped.subtitle}
        seoKeywords={`${mapped.label.toLowerCase()}, private blood tests uk, health screening`}
        canonicalUrl={`https://myhealthcheckup.co.uk/wellness?subcategory=${mapped.slug}`}
        pillLabel={mapped.label}
        headline={mapped.label}
        subtitle={mapped.subtitle}
        searchPlaceholder="Search by symptom or test — e.g. 'cholesterol', 'vitamin D'"
        trustStats={[
          { value: "50,000+", label: "Tests compared" },
          { value: "4.8\u2605", label: "Average rating" },
          { value: "6", label: "Trusted providers" },
        ]}
        filters={["All"]}
        benefitsTitle="What general health tests cover"
        benefits={[
          {
            icon: ShieldCheck,
            title: "Broad health check",
            description:
              "A general panel checks your liver, kidneys, cholesterol and blood count from one sample.",
          },
          {
            icon: Activity,
            title: "Track progress",
            description:
              "Repeat the same panel to see how changes to diet, sleep or exercise show up in your results.",
          },
          {
            icon: HeartPulse,
            title: "Reference ranges",
            description:
              "Each result sits beside a reference range, the span of values found in most healthy adults.",
          },
        ]}
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "General Wellness", href: "/wellness" },
          { label: mapped.label },
        ]}
        compareUrl="/compare?category=wellness"
      />
    );
  }

  return (
    <DbCategoryPage
      canonicalCategory="wellness"
      seoTitle="General health tests | myhealth checkup"
      pillLabel="General health"
      seoDescription="Compare wellness blood tests from UKAS-accredited UK providers, with clear pricing, biomarker lists and typical turnaround times."
      seoKeywords="wellness blood tests, health screening, liver test, kidney test, cholesterol test, vitamin test"
      canonicalUrl="https://myhealthcheckup.co.uk/wellness"
      headline="General health tests"
      subtitle="Compare general health and preventative blood tests from accredited UK providers. Each listing shows the full biomarker list, the price and the typical turnaround time."
      searchPlaceholder="Search by symptom or test — e.g. 'cholesterol', 'vitamin D'"
      trustStats={[
        { value: "50,000+", label: "Tests compared" },
        { value: "4.8\u2605", label: "Average rating" },
        { value: "6", label: "Trusted providers" },
      ]}
      filters={["All"]}
      benefitsTitle="What general health tests cover"
      benefits={[
        {
          icon: ShieldCheck,
          title: "Broad health check",
          description:
            "A general panel checks your liver, kidneys, cholesterol and blood count from one sample.",
        },
        {
          icon: Activity,
          title: "Track progress",
          description:
            "Repeat the same panel to see how changes to diet, sleep or exercise show up in your results.",
        },
        {
          icon: HeartPulse,
          title: "Reference ranges",
          description:
            "Each result sits beside a reference range, the span of values found in most healthy adults.",
        },
      ]}
      breadcrumbs={[
        { label: "Home", href: "/" },
        { label: "General health tests" },
      ]}
      compareUrl="/compare?category=wellness"
    />
  );
};

export default WellnessPage;
