import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Activity, Clock, TrendingUp } from "lucide-react";

const DiabetesTestingPage = () => (
  <DbCategoryPage
    canonicalCategory="diabetes"
    seoTitle="Diabetes blood tests UK | YourHealth Checkup"
    seoDescription="Compare diabetes screening and monitoring tests from UK providers: HbA1c, glucose tolerance and insulin resistance."
    seoKeywords="diabetes test, HbA1c test, glucose tolerance, insulin resistance"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/diabetes"
    headline="Diabetes tests"
    subtitle="Compare tests that measure blood sugar, from UK providers."
    benefitsTitle="Why test for diabetes?"
    benefits={[
      {
        icon: Activity,
        title: "Blood sugar now",
        description:
          "HbA1c reflects your average blood sugar over 2 to 3 months",
      },
      {
        icon: Clock,
        title: "Track progress",
        description: "Monitor HbA1c over time",
      },
      {
        icon: TrendingUp,
        title: "Something to discuss",
        description: "Take a result outside the range to your GP",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Diabetes" }]}
  />
);

export default DiabetesTestingPage;
