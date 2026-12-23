import { DbCategoryPage } from "@/components/category/DbCategoryPage";
import { Activity, Clock, TrendingUp } from "lucide-react";

const DiabetesTestingPage = () => (
  <DbCategoryPage
    canonicalCategory="diabetes"
    seoTitle="Diabetes blood tests UK | myhealth checkup"
    pillLabel="Diabetes"
    seoDescription="Compare diabetes screening and monitoring tests from UK providers — HbA1c, glucose tolerance and insulin resistance testing."
    seoKeywords="diabetes test, HbA1c test, glucose tolerance, insulin resistance"
    canonicalUrl="https://myhealthcheckup.co.uk/tests/diabetes"
    headline="Diabetes tests"
    subtitle="Compare HbA1c and glucose blood tests from UK providers. HbA1c shows your average blood sugar over the past two to three months, so you can spot prediabetes or see how a change in diet or treatment is working."
    searchPlaceholder="Search by test — e.g. 'HbA1c', 'glucose'"
    trustStats={[
      { value: "20,000+", label: "Tests compared" },
      { value: "4.7★", label: "Average rating" },
      { value: "6", label: "Trusted providers" },
    ]}
    filters={["All"]}
    benefitsTitle="What diabetes tests can tell you"
    benefits={[
      {
        icon: Activity,
        title: "Spot raised blood sugar",
        description:
          "An HbA1c of 42 to 47 mmol/mol suggests prediabetes, where blood sugar runs higher than normal but below the level for diabetes.",
      },
      {
        icon: Clock,
        title: "Track change over time",
        description:
          "Repeat tests a few months apart show whether your average blood sugar is rising or falling.",
      },
      {
        icon: TrendingUp,
        title: "Talk to your GP",
        description:
          "Take a result outside the reference range to your GP. A private test does not replace NHS diabetes care.",
      },
    ]}
    breadcrumbs={[{ label: "Home", href: "/" }, { label: "Diabetes" }]}
    compareUrl="/compare?category=diabetes"
  />
);

export default DiabetesTestingPage;
