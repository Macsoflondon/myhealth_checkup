import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Activity, Clock, TrendingUp } from "lucide-react";

const DiabetesTestingPage = () => (
  <DbCategoryPage
    canonicalCategory="diabetes"
    seoTitle="Diabetes blood tests UK | YourHealth Checkup"
    seoDescription="Compare diabetes screening and monitoring tests from UK providers — HbA1c, glucose tolerance and insulin resistance testing."
    seoKeywords="diabetes test, HbA1c test, glucose tolerance, insulin resistance"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/diabetes"
    headline="Diabetes tests"
    subtitle="Comprehensive diabetes screening and monitoring tests to manage your metabolic health proactively."
    benefitsTitle="Why test for diabetes?"
    benefits={[
      {
        icon: Activity,
        title: "Early detection",
        description: "Catch pre-diabetes before it progresses",
      },
      {
        icon: Clock,
        title: "Track progress",
        description: "Monitor HbA1c over time",
      },
      {
        icon: TrendingUp,
        title: "Optimise health",
        description: "Guide lifestyle and treatment decisions",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Diabetes" }]}
  />
);

export default DiabetesTestingPage;
