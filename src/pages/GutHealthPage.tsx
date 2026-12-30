import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Shield, Activity, Heart } from "lucide-react";

const GutHealthPage = () => (
  <DbCategoryPage
    canonicalCategory="gut"
    seoTitle="Gut health tests | YourHealth Checkup"
    seoDescription="Compare gut health and microbiome tests from trusted UK providers — digestive markers, food intolerance and bacterial analysis."
    seoKeywords="gut health test, microbiome test, food intolerance, digestive health"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/gut"
    headline="Gut health tests"
    subtitle="Advanced testing for digestive health, food intolerances and the gut-body connection."
    benefitsTitle="Why test your gut?"
    benefits={[
      {
        icon: Shield,
        title: "Immunity",
        description: "70% of immune system is in your gut",
      },
      {
        icon: Activity,
        title: "Mental Health",
        description: "Gut produces 90% of serotonin",
      },
      {
        icon: Heart,
        title: "Whole-body health",
        description: "Gut bacteria affect cholesterol and energy",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Gut Health" }]}
  />
);

export default GutHealthPage;
