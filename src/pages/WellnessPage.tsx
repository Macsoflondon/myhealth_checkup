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
        benefitsTitle="Why choose wellness testing?"
        benefits={[
          {
            icon: ShieldCheck,
            title: "Early insight",
            description: "Spot changes in key markers before symptoms appear",
          },
          {
            icon: Activity,
            title: "Track progress",
            description:
              "Monitor how lifestyle changes affect your results over time",
          },
          {
            icon: HeartPulse,
            title: "Preventative care",
            description: "Build a clearer picture of your long-term health",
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
      subtitle="Compare wellness and preventative blood tests from accredited UK providers — full biomarker lists, transparent pricing and typical turnaround times."
      searchPlaceholder="Search by symptom or test — e.g. 'cholesterol', 'vitamin D'"
      trustStats={[
        { value: "50,000+", label: "Tests compared" },
        { value: "4.8\u2605", label: "Average rating" },
        { value: "6", label: "Trusted providers" },
      ]}
      filters={["All"]}
      benefitsTitle="Why choose wellness testing?"
      benefits={[
        {
          icon: ShieldCheck,
          title: "Early insight",
          description: "Spot changes in key markers before symptoms appear",
        },
        {
          icon: Activity,
          title: "Track progress",
          description:
            "Monitor how lifestyle changes affect your results over time",
        },
        {
          icon: HeartPulse,
          title: "Preventative care",
          description: "Build a clearer picture of your long-term health",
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
