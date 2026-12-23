import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Shield, Activity, Users } from "lucide-react";

const MensHealthPage = () => (
  <DbCategoryPage
    canonicalCategory="mens-health"
    seoTitle="Men's health tests | myhealth checkup"
    pillLabel="Men's health"
    seoDescription="Comprehensive men's health testing including testosterone, prostate PSA, erectile dysfunction, and complete male wellness screening from £45."
    seoKeywords="men's health tests, testosterone test, prostate PSA test, male hormones, erectile dysfunction test, well man test"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/mens-health"
    headline="Men's health tests"
    subtitle="Compare men's health blood tests from UK providers, covering testosterone, PSA (prostate-specific antigen) and general health markers. Testosterone peaks in the morning, so check each provider's collection advice before you book."
    searchPlaceholder="Search by symptom or test — e.g. 'testosterone', 'prostate'"
    trustStats={[
      { value: "50,000+", label: "Tests compared" },
      { value: "4.8★", label: "Average rating" },
      { value: "6", label: "Trusted providers" },
    ]}
    filters={["All"]}
    benefitsTitle="What men's health tests measure"
    benefits={[
      {
        icon: Shield,
        title: "Testosterone",
        description:
          "Tests report total testosterone and often free testosterone, the share your body can use. Low levels can cause tiredness and low libido.",
      },
      {
        icon: Activity,
        title: "Prostate checks",
        description:
          "PSA can rise with prostate cancer, but also with an enlarged prostate, an infection or recent cycling. Discuss a raised result with your GP.",
      },
      {
        icon: Users,
        title: "Wider health markers",
        description:
          "Many men's panels add cholesterol, HbA1c (average blood sugar) and liver function, so one sample covers several checks.",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Men's Health" }]}
    compareUrl="/compare?category=mens-health"
  />
);

export default MensHealthPage;
