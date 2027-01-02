import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Shield, Activity, Users } from "lucide-react";

const MensHealthPage = () => (
  <DbCategoryPage
    canonicalCategory="mens-health"
    seoTitle="Men's health tests | YourHealth Checkup"
    seoDescription="Compare men's health tests from UK providers: testosterone, PSA, erectile dysfunction and wider health checks."
    seoKeywords="men's health tests, testosterone test, prostate PSA test, male hormones, erectile dysfunction test, well man test"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/mens-health"
    headline="Men's health tests"
    subtitle="Compare men's health tests from UK providers: testosterone, PSA, erectile dysfunction and wider health checks."
    benefitsTitle="What men's health tests tell you"
    benefits={[
      {
        icon: Shield,
        title: "What they measure",
        description:
          "Testosterone, PSA, cholesterol and other markers, by test",
      },
      {
        icon: Activity,
        title: "Compare like for like",
        description:
          "See the price with its sample, the biomarkers and the result time",
      },
      {
        icon: Users,
        title: "After your result",
        description:
          "Take a result outside the range, or any symptom, to your GP",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Men's Health" }]}
  />
);

export default MensHealthPage;
