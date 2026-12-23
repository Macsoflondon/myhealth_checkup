import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Shield, Activity, Heart } from "lucide-react";

const GutHealthPage = () => (
  <DbCategoryPage
    canonicalCategory="gut"
    seoTitle="Gut health tests | myhealth checkup"
    pillLabel="Gut Health"
    seoDescription="Compare gut health and microbiome tests from trusted UK providers — digestive markers, food intolerance and bacterial analysis."
    seoKeywords="gut health test, microbiome test, food intolerance, digestive health"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/gut"
    headline="Gut health tests"
    subtitle="Compare gut health tests from UK providers, including coeliac blood tests, stool tests and microbiome analysis, which profiles the bacteria living in your gut."
    searchPlaceholder="Search by symptom or test — e.g. 'bloating', 'microbiome'"
    trustStats={[
      { value: "12,000+", label: "Tests compared" },
      { value: "4.6★", label: "Average rating" },
      { value: "5", label: "Trusted providers" },
    ]}
    filters={["All"]}
    benefitsTitle="What gut health tests can show"
    benefits={[
      {
        icon: Shield,
        title: "Coeliac screening",
        description:
          "A tTG (tissue transglutaminase) antibody test checks for coeliac disease. Keep eating gluten in the weeks before the test, or the result may read falsely normal.",
      },
      {
        icon: Activity,
        title: "Stool tests",
        description:
          "Stool tests look for blood, inflammation or infection in the gut. Take a positive result to your GP.",
      },
      {
        icon: Heart,
        title: "Microbiome limits",
        description:
          "Microbiome tests describe which bacteria live in your gut. Researchers have not agreed what a healthy profile looks like, so treat the results as general information.",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Gut Health" }]}
    compareUrl="/compare?category=gut-health"
  />
);

export default GutHealthPage;
